import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { fileAssets, paymentReceipts } from "@/db/schema";
import { requireAcademyAccess } from "@/lib/auth/session";
import { getPrivateObjectUrl } from "@/lib/storage/neon-object-storage";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const academyId = params.get("academyId");
  const receiptId = params.get("receiptId");
  if (!z.string().uuid().safeParse(academyId).success || !z.string().uuid().safeParse(receiptId).success) {
    return Response.json({ error: "academyId y receiptId deben ser UUID válidos." }, { status: 400 });
  }

  const access = await requireAcademyAccess(academyId!, ["academy_owner", "academy_admin", "finance"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const [asset] = await getDb()
    .select({ objectKey: fileAssets.objectKey, mimeType: fileAssets.mimeType })
    .from(paymentReceipts)
    .innerJoin(fileAssets, and(eq(fileAssets.id, paymentReceipts.imageAssetId!), eq(fileAssets.academyId, academyId!)))
    .where(and(eq(paymentReceipts.id, receiptId!), eq(paymentReceipts.academyId, academyId!)))
    .limit(1);

  if (!asset) return Response.json({ error: "Archivo no encontrado." }, { status: 404 });

  try {
    return Response.json({ ok: true, url: await getPrivateObjectUrl(asset.objectKey), mimeType: asset.mimeType, expiresIn: 300 });
  } catch {
    console.error("Payment asset URL generation failed", { academyId, receiptId });
    return Response.json({ error: "No se pudo generar el acceso temporal al comprobante." }, { status: 503 });
  }
}
