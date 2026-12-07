import { performance } from "node:perf_hooks";
import { and, asc, eq, isNotNull, lte, like } from "drizzle-orm";
import { getDb } from "@/db";
import { withTransaction } from "@/db/transaction";
import { fileAssets, paymentReceipts } from "@/db/schema";
import { getVoucherImageRetentionCutoff } from "@/lib/payments/retention";
import { deletePrivateObject } from "@/lib/storage/neon-object-storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return Response.json({ error: "La tarea de retención no está configurada." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  const runStartedAt = performance.now();
  const cutoff = getVoucherImageRetentionCutoff();
  const db = getDb();
  const expiredAssets = await db
    .select({
      receiptId: paymentReceipts.id,
      academyId: paymentReceipts.academyId,
      assetId: fileAssets.id,
      objectKey: fileAssets.objectKey,
    })
    .from(paymentReceipts)
    .innerJoin(fileAssets, eq(fileAssets.id, paymentReceipts.imageAssetId!))
    .where(and(
      isNotNull(paymentReceipts.imageAssetId),
      lte(paymentReceipts.submittedAt, cutoff),
      eq(fileAssets.academyId, paymentReceipts.academyId),
      eq(fileAssets.provider, "neon_object_storage"),
      eq(fileAssets.isPrivate, true),
      like(fileAssets.objectKey, "academies/%/vouchers/%"),
    ))
    .orderBy(asc(paymentReceipts.submittedAt))
    .limit(100);

  let deleted = 0;
  let failed = 0;
  let skipped = 0;
  let databaseTransactionDurationMs = 0;

  for (const item of expiredAssets) {
    if (!item.objectKey.startsWith(`academies/${item.academyId}/vouchers/`)) {
      skipped += 1;
      continue;
    }

    try {
      await deletePrivateObject(item.objectKey);
      const transactionStartedAt = performance.now();
      try {
        await withTransaction(async (tx) => {
          await tx
            .update(paymentReceipts)
            .set({ imageKey: null, imageAssetId: null, updatedAt: new Date() })
            .where(and(
              eq(paymentReceipts.id, item.receiptId),
              eq(paymentReceipts.academyId, item.academyId),
              eq(paymentReceipts.imageAssetId, item.assetId),
              lte(paymentReceipts.submittedAt, cutoff),
            ));
          await tx
            .delete(fileAssets)
            .where(and(
              eq(fileAssets.id, item.assetId),
              eq(fileAssets.academyId, item.academyId),
              eq(fileAssets.objectKey, item.objectKey),
            ));
        });
      } finally {
        databaseTransactionDurationMs += performance.now() - transactionStartedAt;
      }
      deleted += 1;
    } catch {
      // Keep the metadata for the next run to retry; never log object keys or voucher data.
      failed += 1;
      console.error("Expired voucher image cleanup failed", { receiptId: item.receiptId });
    }
  }

  const durationMs = performance.now() - runStartedAt;
  const measurement = {
    examined: expiredAssets.length,
    deleted,
    failed,
    skipped,
    durationMs: Number(durationMs.toFixed(2)),
    databaseTransactionDurationMs: Number(databaseTransactionDurationMs.toFixed(2)),
  };
  console.info("Voucher image retention completed", measurement);

  return Response.json({
    ok: failed === 0,
    cutoff: cutoff.toISOString(),
    ...measurement,
    remainingMayNeedAnotherRun: expiredAssets.length === 100,
  });
}
