import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { withTransaction } from "@/db/transaction";
import type { TransactionDatabase } from "@/db/transaction";
import {
  academies,
  academyMemberships,
  athletes,
  auditLogs,
  billingCharges,
  fileAssets,
  guardianAthletes,
  guardianProfiles,
  paymentAllocations,
  paymentReceipts,
  telegramBindings,
} from "@/db/schema";
import { isAcademyAccessBlocked } from "@/lib/auth/academy-status";
import { verifyVoucherWithConsensus, type VoucherConsensusResult } from "@/lib/ai/consensus";
import type { VoucherVerification } from "@/lib/ai/verify-voucher";
import { formatPaymentAmountCents, parsePaymentAmountCents } from "@/lib/payments/amount";
import { deletePrivateObject, getPrivateObjectUrl, isObjectStorageConfigured, uploadPrivateObject } from "@/lib/storage/neon-object-storage";
import {
  decideVoucherPayment,
  normalizeOperationNumber,
  normalizeVoucherCurrency,
  parseOperationDate,
} from "@/lib/payments/decision";
import { validatePaymentImage } from "@/lib/payments/validation";

type PaymentSource = "telegram" | "portal";

export type PaymentSubmissionInput = {
  academyId: string;
  athleteId: string;
  guardianProfileId?: string | null;
  billingPeriod: string;
  declaredAmount: number;
  method: "yape" | "plin";
  bytes: Buffer;
  mimeType: string;
  originalFilename?: string | null;
  uploadedByUserId?: string | null;
  telegramUserId?: string | null;
  source: PaymentSource;
};

export type PaymentSubmissionResult = {
  receiptId: string;
  status: "pending_review" | "verified" | "rejected" | "needs_review";
  autoApplied: boolean;
  operationNumber: string | null;
  reason: string | null;
};

async function assertCurrentPaymentAccess(tx: TransactionDatabase, input: PaymentSubmissionInput) {
  const userId = input.uploadedByUserId;
  if (!userId) {
    if (input.source === "telegram") throw new Error("PAYMENT_ACCESS_REVOKED");
    return;
  }
  if (!input.telegramUserId) throw new Error("PAYMENT_ACCESS_REVOKED");

  const [membership] = await tx
    .select({ id: academyMemberships.id, role: academyMemberships.role })
    .from(academyMemberships)
    .where(and(
      eq(academyMemberships.academyId, input.academyId),
      eq(academyMemberships.userId, userId),
      eq(academyMemberships.status, "active"),
    ))
    .for("update")
    .limit(1);
  if (!membership) throw new Error("PAYMENT_ACCESS_REVOKED");

  const [binding] = await tx
    .select({ id: telegramBindings.id })
    .from(telegramBindings)
    .where(and(
      eq(telegramBindings.academyId, input.academyId),
      eq(telegramBindings.userId, userId),
      eq(telegramBindings.telegramUserId, input.telegramUserId),
      eq(telegramBindings.isActive, true),
    ))
    .for("update")
    .limit(1);
  if (!binding) throw new Error("PAYMENT_ACCESS_REVOKED");

  if (input.guardianProfileId) {
    if (membership.role !== "guardian") throw new Error("PAYMENT_ACCESS_REVOKED");
    const [profile] = await tx
      .select({ id: guardianProfiles.id })
      .from(guardianProfiles)
      .where(and(
        eq(guardianProfiles.id, input.guardianProfileId),
        eq(guardianProfiles.academyId, input.academyId),
        eq(guardianProfiles.userId, userId),
        eq(guardianProfiles.membershipId, membership.id),
      ))
      .for("update")
      .limit(1);
    if (!profile) throw new Error("PAYMENT_ACCESS_REVOKED");

    const [link] = await tx
      .select({ id: guardianAthletes.id })
      .from(guardianAthletes)
      .where(and(
        eq(guardianAthletes.academyId, input.academyId),
        eq(guardianAthletes.guardianProfileId, profile.id),
        eq(guardianAthletes.athleteId, input.athleteId),
        eq(guardianAthletes.isActive, true),
      ))
      .for("update")
      .limit(1);
    if (!link) throw new Error("PAYMENT_ACCESS_REVOKED");
    return;
  }

  if (membership.role !== "athlete") throw new Error("PAYMENT_ACCESS_REVOKED");
  const [athlete] = await tx
    .select({ id: athletes.id })
    .from(athletes)
    .where(and(
      eq(athletes.id, input.athleteId),
      eq(athletes.academyId, input.academyId),
      eq(athletes.userId, userId),
    ))
    .for("update")
    .limit(1);
  if (!athlete) throw new Error("PAYMENT_ACCESS_REVOKED");
}

async function auditInTransaction(
  tx: TransactionDatabase,
  input: {
    academyId: string;
    actorUserId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  await tx.insert(auditLogs).values({
    scope: "academy",
    academyId: input.academyId,
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    metadata: input.metadata ?? null,
  });
}

async function incrementChargeBalance(
  tx: TransactionDatabase,
  input: { academyId: string; chargeId: string; amountCents: number; currentPaidCents: number; chargeAmountCents: number },
) {
  const nextPaidCents = input.currentPaidCents + input.amountCents;
  if (input.amountCents <= 0 || nextPaidCents > input.chargeAmountCents) return false;

  const amount = formatPaymentAmountCents(input.amountCents);
  const [updated] = await tx
    .update(billingCharges)
    .set({
      paidAmount: sql`${billingCharges.paidAmount} + ${amount}::numeric`,
      status: nextPaidCents >= input.chargeAmountCents ? "paid" : "partial",
      updatedAt: new Date(),
    })
    .where(and(
      eq(billingCharges.id, input.chargeId),
      eq(billingCharges.academyId, input.academyId),
      ne(billingCharges.status, "paid"),
      ne(billingCharges.status, "waived"),
      ne(billingCharges.status, "cancelled"),
      sql`${billingCharges.paidAmount}::numeric + ${amount}::numeric <= ${billingCharges.amount}::numeric`,
    ))
    .returning({ id: billingCharges.id });

  return Boolean(updated);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : null;
}

function getStoredPaymentDecision(value: unknown) {
  const root = asRecord(value);
  const decision = asRecord(root?.decision);
  const verification = asRecord(root?.verification);
  const configuredOperationNumber = typeof decision?.normalizedOperationNumber === "string"
    ? decision.normalizedOperationNumber
    : typeof verification?.operationNumber === "string"
      ? verification.operationNumber
      : null;

  return {
    duplicateOperation: decision?.duplicateOperation === true,
    normalizedOperationNumber: normalizeOperationNumber(configuredOperationNumber),
  };
}

export async function submitPayment(input: PaymentSubmissionInput): Promise<PaymentSubmissionResult> {
  const [academy] = await getDb()
    .select({ status: academies.status })
    .from(academies)
    .where(eq(academies.id, input.academyId))
    .limit(1);
  if (!academy || isAcademyAccessBlocked(academy.status)) {
    throw new Error("ACADEMY_NOT_OPERATIONAL");
  }

  if (!isObjectStorageConfigured()) {
    throw new Error("PAYMENT_STORAGE_NOT_CONFIGURED");
  }

  const [openCharge] = await getDb()
    .select({ amount: billingCharges.amount, paidAmount: billingCharges.paidAmount })
    .from(billingCharges)
    .where(and(
      eq(billingCharges.academyId, input.academyId),
      eq(billingCharges.athleteId, input.athleteId),
      eq(billingCharges.billingPeriod, input.billingPeriod),
      ne(billingCharges.status, "paid"),
      ne(billingCharges.status, "waived"),
      ne(billingCharges.status, "cancelled"),
    ))
    .limit(1);
  if (!openCharge || Math.round((Number(openCharge.amount) - Number(openCharge.paidAmount)) * 100) <= 0) {
    throw new Error("PAYMENT_CHARGE_NOT_OPEN");
  }
  if (Math.round(input.declaredAmount * 100) > Math.round((Number(openCharge.amount) - Number(openCharge.paidAmount)) * 100)) {
    throw new Error("PAYMENT_AMOUNT_EXCEEDS_BALANCE");
  }

  const image = validatePaymentImage({ bytes: input.bytes, mimeType: input.mimeType });

  const stored = await uploadPrivateObject({
    academyId: input.academyId,
    bytes: input.bytes,
    mimeType: image.mimeType,
    originalFilename: input.originalFilename,
  });

  let receiptId: string;
  try {
    receiptId = await withTransaction(async (tx) => {
      const [currentAcademy] = await tx
        .select({ status: academies.status })
        .from(academies)
        .where(eq(academies.id, input.academyId))
        .for("update")
        .limit(1);
      if (!currentAcademy || isAcademyAccessBlocked(currentAcademy.status)) {
        throw new Error("ACADEMY_NOT_OPERATIONAL");
      }
      await assertCurrentPaymentAccess(tx, input);

      const [currentCharge] = await tx
        .select({ amount: billingCharges.amount, paidAmount: billingCharges.paidAmount })
        .from(billingCharges)
        .where(and(
          eq(billingCharges.academyId, input.academyId),
          eq(billingCharges.athleteId, input.athleteId),
          eq(billingCharges.billingPeriod, input.billingPeriod),
          ne(billingCharges.status, "paid"),
          ne(billingCharges.status, "waived"),
          ne(billingCharges.status, "cancelled"),
        ))
        .for("update")
        .limit(1);
      if (!currentCharge || Math.round((Number(currentCharge.amount) - Number(currentCharge.paidAmount)) * 100) <= 0) {
        throw new Error("PAYMENT_CHARGE_NOT_OPEN");
      }
      if (Math.round(input.declaredAmount * 100) > Math.round((Number(currentCharge.amount) - Number(currentCharge.paidAmount)) * 100)) {
        throw new Error("PAYMENT_AMOUNT_EXCEEDS_BALANCE");
      }
      const [asset] = await tx
        .insert(fileAssets)
        .values({
          academyId: input.academyId,
          uploadedByUserId: input.uploadedByUserId ?? null,
          provider: "neon_object_storage",
          objectKey: stored.objectKey,
          originalFilename: input.originalFilename ?? null,
          mimeType: image.mimeType,
          byteSize: stored.byteSize,
          sha256: stored.sha256,
          isPrivate: true,
          metadata: { source: input.source },
        })
        .returning({ id: fileAssets.id });
      if (!asset) throw new Error("FILE_ASSET_INSERT_FAILED");

      const [receipt] = await tx
        .insert(paymentReceipts)
        .values({
          academyId: input.academyId,
          athleteId: input.athleteId,
          guardianProfileId: input.guardianProfileId ?? null,
          billingPeriod: input.billingPeriod,
          declaredAmount: input.declaredAmount.toFixed(2),
          method: input.method,
          imageKey: stored.objectKey,
          imageAssetId: asset.id,
          status: "pending_review",
        })
        .returning({ id: paymentReceipts.id });
      if (!receipt) throw new Error("PAYMENT_RECEIPT_INSERT_FAILED");

      await auditInTransaction(tx, {
        academyId: input.academyId,
        actorUserId: input.uploadedByUserId,
        action: "payment.receipt_submitted",
        entityType: "payment_receipt",
        entityId: receipt.id,
        metadata: { source: input.source, mimeType: image.mimeType, byteSize: stored.byteSize },
      });
      return receipt.id;
    });
  } catch (error) {
    console.error("Payment receipt persistence failed", { academyId: input.academyId, source: input.source });
    try {
      await deletePrivateObject(stored.objectKey);
    } catch {
      console.error("Payment object cleanup failed", { academyId: input.academyId });
    }
    throw error;
  }

  let consensus: VoucherConsensusResult;
  try {
    let imageUrl: string | undefined;
    try {
      imageUrl = await getPrivateObjectUrl(stored.objectKey, 300);
    } catch {
      // Providers that support inline images can still continue if signing fails.
      // OrcaRouter will fall back to the in-memory data URL in that case.
    }
    consensus = await verifyVoucherWithConsensus({
      imageBase64: input.bytes.toString("base64"),
      mimeType: image.mimeType,
      imageUrl,
      declaredAmount: input.declaredAmount,
      paymentMethod: input.method,
    });
  } catch {
    await getDb()
      .update(paymentReceipts)
      .set({ status: "pending_review", rejectionReason: "La validación automática no estuvo disponible.", updatedAt: new Date() })
      .where(eq(paymentReceipts.id, receiptId));
    return { receiptId, status: "pending_review", autoApplied: false, operationNumber: null, reason: "La validación automática no estuvo disponible." };
  }

  const verification: VoucherVerification | null = consensus.verification;
  if (!verification) {
    await getDb()
      .update(paymentReceipts)
      .set({
        status: "pending_review",
        rejectionReason: consensus.reason,
        aiExtracted: {
          consensus: {
            status: consensus.status,
            autoApprovalEligible: false,
            reason: consensus.reason,
          },
          verification: null,
          attempts: consensus.attempts,
        },
        updatedAt: new Date(),
      })
      .where(eq(paymentReceipts.id, receiptId));
    return { receiptId, status: "pending_review", autoApplied: false, operationNumber: null, reason: consensus.reason };
  }

  const extractedAmount = verification.amount;
  const operationNumber = normalizeOperationNumber(verification.operationNumber);
  const currency = normalizeVoucherCurrency(verification.currency);
  const operationDate = parseOperationDate(verification.operationDate);
  return withTransaction(async (tx) => {
    const [lockedReceipt] = await tx
      .select()
      .from(paymentReceipts)
      .where(and(
        eq(paymentReceipts.id, receiptId),
        eq(paymentReceipts.academyId, input.academyId),
      ))
      .for("update")
      .limit(1);

    if (!lockedReceipt) throw new Error("PAYMENT_RECEIPT_NOT_FOUND");
    if (lockedReceipt.status !== "pending_review" || lockedReceipt.aiExtracted !== null) {
      return {
        receiptId,
        status: lockedReceipt.status,
        autoApplied: false,
        operationNumber: lockedReceipt.operationNumber,
        reason: lockedReceipt.rejectionReason,
      };
    }

    const duplicateOperation = operationNumber
      ? Boolean((await tx
          .select({ id: paymentReceipts.id })
          .from(paymentReceipts)
          .where(and(
            eq(paymentReceipts.academyId, input.academyId),
            sql`upper(regexp_replace(${paymentReceipts.operationNumber}, '[^a-zA-Z0-9]', '', 'g')) = ${operationNumber}`,
            ne(paymentReceipts.id, receiptId),
          ))
          .limit(1))[0])
      : false;
    const candidateCharges = extractedAmount === null
      ? []
      : await tx
          .select()
          .from(billingCharges)
          .where(and(
            eq(billingCharges.academyId, input.academyId),
            eq(billingCharges.athleteId, input.athleteId),
            eq(billingCharges.billingPeriod, input.billingPeriod),
            ne(billingCharges.status, "paid"),
            ne(billingCharges.status, "waived"),
            ne(billingCharges.status, "cancelled"),
          ))
          .for("update");
    const extractedAmountCents = parsePaymentAmountCents(extractedAmount);
    const matchingCharges = candidateCharges.filter((charge) =>
      currency !== null
      && extractedAmountCents !== null
      && normalizeVoucherCurrency(charge.currency) === currency
      && parsePaymentAmountCents(charge.amount) !== null
      && parsePaymentAmountCents(charge.paidAmount) !== null
      && parsePaymentAmountCents(charge.amount)! - parsePaymentAmountCents(charge.paidAmount)! === extractedAmountCents);
    const decision = decideVoucherPayment({
      verification,
      declaredAmount: input.declaredAmount,
      operationDate,
      duplicateOperation,
      matchingChargeCount: matchingCharges.length,
    });
    let canAutoApply = consensus.autoApprovalEligible && decision.autoApply;
    const charge = canAutoApply ? matchingCharges[0] : null;
    let status: "verified" | "needs_review" = canAutoApply ? "verified" : "needs_review";
    const persistedOperationNumber = duplicateOperation ? null : operationNumber;
    let reason = canAutoApply ? null : consensus.autoApprovalEligible ? decision.reason : consensus.reason;

    const chargeAmountCents = charge ? parsePaymentAmountCents(charge.amount) : null;
    const currentPaidCents = charge ? parsePaymentAmountCents(charge.paidAmount) : null;
    if (charge && extractedAmountCents !== null && chargeAmountCents !== null && currentPaidCents !== null) {
      canAutoApply = await incrementChargeBalance(tx, {
        academyId: input.academyId,
        chargeId: charge.id,
        amountCents: extractedAmountCents,
        currentPaidCents,
        chargeAmountCents,
      });
      if (!canAutoApply) {
        status = "needs_review";
        reason = "El saldo del cargo cambió durante la validación; requiere revisión manual.";
      }
    } else {
      canAutoApply = false;
    }
    if (canAutoApply) status = "verified";

    await tx
      .update(paymentReceipts)
      .set({
        extractedAmount: extractedAmount?.toFixed(2) ?? null,
        currency: currency ?? "PEN",
        operationNumber: persistedOperationNumber,
        operationDate,
        status,
        verificationSource: consensus.status === "agreed" ? "consensus" : "gemini",
        aiConfidence: verification.confidence.toFixed(4),
        aiExtracted: {
          consensus: {
            status: consensus.status,
            autoApprovalEligible: consensus.autoApprovalEligible,
            reason: consensus.reason,
          },
          verification,
          decision: {
            duplicateOperation,
            normalizedOperationNumber: operationNumber,
            currency,
          },
          attempts: consensus.attempts,
        },
        rejectionReason: reason,
        updatedAt: new Date(),
      })
      .where(and(
        eq(paymentReceipts.id, receiptId),
        eq(paymentReceipts.academyId, input.academyId),
        eq(paymentReceipts.status, "pending_review"),
      ));

    if (canAutoApply && charge && extractedAmountCents !== null) {
      await tx.insert(paymentAllocations).values({
        academyId: input.academyId,
        paymentReceiptId: receiptId,
        billingChargeId: charge.id,
        amount: formatPaymentAmountCents(extractedAmountCents),
        allocatedByUserId: input.uploadedByUserId ?? null,
      });
    }

    await auditInTransaction(tx, {
      academyId: input.academyId,
      actorUserId: input.uploadedByUserId,
      action: canAutoApply ? "payment.auto_applied" : "payment.needs_review",
      entityType: "payment_receipt",
      entityId: receiptId,
      metadata: {
        source: input.source,
        autoApplied: canAutoApply,
        confidence: verification.confidence,
        declaredAmount: Number(lockedReceipt.declaredAmount),
        extractedAmount,
        reviewedAmount: canAutoApply && extractedAmountCents !== null
          ? Number(formatPaymentAmountCents(extractedAmountCents))
          : null,
        amountSource: canAutoApply ? "consensus" : null,
        hasOperationNumber: Boolean(operationNumber),
        duplicateOperation,
        consensusStatus: consensus.status,
      },
    });

    return {
      receiptId,
      status,
      autoApplied: canAutoApply,
      operationNumber: persistedOperationNumber,
      reason,
    };
  });
}

type PaymentReviewInputBase = {
  academyId: string;
  receiptId: string;
  reason?: string | null;
  reviewerUserId: string;
};

export type PaymentReviewInput = PaymentReviewInputBase & (
  | { action: "approve"; chargeId: string; reviewedAmount: string }
  | { action: "reject"; chargeId?: string }
);

export async function reviewPayment(input: PaymentReviewInput) {
  return withTransaction(async (tx) => {
    const [receipt] = await tx
      .select()
      .from(paymentReceipts)
      .where(and(eq(paymentReceipts.id, input.receiptId), eq(paymentReceipts.academyId, input.academyId)))
      .for("update")
      .limit(1);

    if (!receipt) throw new Error("PAYMENT_RECEIPT_NOT_FOUND");

    if (input.action === "reject") {
      if (receipt.status === "verified") throw new Error("PAYMENT_ALREADY_VERIFIED");
      if (receipt.status === "rejected") {
        return { receiptId: receipt.id, status: "rejected" as const, alreadyApplied: true };
      }

      await tx
        .update(paymentReceipts)
        .set({
          status: "rejected",
          rejectionReason: input.reason?.trim() || "Comprobante rechazado por la academia.",
          reviewedByUserId: input.reviewerUserId,
          reviewedAt: new Date(),
          verificationSource: "manual",
          updatedAt: new Date(),
        })
        .where(and(eq(paymentReceipts.id, input.receiptId), eq(paymentReceipts.academyId, input.academyId)));

      await auditInTransaction(tx, {
        academyId: input.academyId,
        actorUserId: input.reviewerUserId,
        action: "payment.rejected",
        entityType: "payment_receipt",
        entityId: input.receiptId,
        metadata: { reason: input.reason?.trim() || null },
      });

      return { receiptId: receipt.id, status: "rejected" as const, alreadyApplied: false };
    }

    if (receipt.status === "verified") {
      return { receiptId: receipt.id, status: "verified" as const, alreadyApplied: true };
    }
    if (receipt.status === "rejected") throw new Error("PAYMENT_ALREADY_REJECTED");
    if (receipt.status !== "pending_review" && receipt.status !== "needs_review") {
      throw new Error("PAYMENT_NOT_REVIEWABLE");
    }
    if (!input.chargeId) throw new Error("PAYMENT_CHARGE_REQUIRED");
    const amountCents = parsePaymentAmountCents(input.reviewedAmount);
    if (amountCents === null || amountCents <= 0) throw new Error("PAYMENT_AMOUNT_INVALID");

    const storedDecision = getStoredPaymentDecision(receipt.aiExtracted);
    if (storedDecision.duplicateOperation) throw new Error("PAYMENT_DUPLICATE_OPERATION");

    const normalizedOperationNumber = normalizeOperationNumber(receipt.operationNumber)
      ?? storedDecision.normalizedOperationNumber;
    if (normalizedOperationNumber) {
      const [duplicate] = await tx
        .select({ id: paymentReceipts.id })
        .from(paymentReceipts)
        .where(and(
          eq(paymentReceipts.academyId, input.academyId),
          sql`upper(regexp_replace(${paymentReceipts.operationNumber}, '[^a-zA-Z0-9]', '', 'g')) = ${normalizedOperationNumber}`,
          ne(paymentReceipts.id, input.receiptId),
        ))
        .limit(1);
      if (duplicate) throw new Error("PAYMENT_DUPLICATE_OPERATION");
    }

    const [charge] = await tx
      .select()
      .from(billingCharges)
      .where(and(eq(billingCharges.id, input.chargeId), eq(billingCharges.academyId, input.academyId)))
      .for("update")
      .limit(1);
    if (!charge || charge.athleteId !== receipt.athleteId) throw new Error("PAYMENT_CHARGE_NOT_FOUND");
    if (["paid", "waived", "cancelled"].includes(charge.status)) throw new Error("PAYMENT_CHARGE_CLOSED");

    const chargeAmountCents = parsePaymentAmountCents(charge.amount);
    const paidAmountCents = parsePaymentAmountCents(charge.paidAmount);
    if (chargeAmountCents === null || paidAmountCents === null || amountCents > chargeAmountCents - paidAmountCents) {
      throw new Error("PAYMENT_AMOUNT_EXCEEDS_BALANCE");
    }

    const chargeUpdated = await incrementChargeBalance(tx, {
      academyId: input.academyId,
      chargeId: charge.id,
      amountCents,
      currentPaidCents: paidAmountCents,
      chargeAmountCents,
    });
    if (!chargeUpdated) throw new Error("PAYMENT_AMOUNT_EXCEEDS_BALANCE");

    await tx.insert(paymentAllocations).values({
      academyId: input.academyId,
      paymentReceiptId: receipt.id,
      billingChargeId: charge.id,
      amount: formatPaymentAmountCents(amountCents),
      allocatedByUserId: input.reviewerUserId,
    });

    const [updatedReceipt] = await tx
      .update(paymentReceipts)
      .set({
        status: "verified",
        reviewedByUserId: input.reviewerUserId,
        reviewedAt: new Date(),
        verificationSource: "manual",
        rejectionReason: null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(paymentReceipts.id, input.receiptId),
        eq(paymentReceipts.academyId, input.academyId),
        eq(paymentReceipts.status, receipt.status),
      ))
      .returning({ id: paymentReceipts.id });
    if (!updatedReceipt) throw new Error("PAYMENT_NOT_REVIEWABLE");

    await auditInTransaction(tx, {
      academyId: input.academyId,
      actorUserId: input.reviewerUserId,
      action: "payment.manually_applied",
      entityType: "payment_receipt",
      entityId: input.receiptId,
      metadata: {
        chargeId: charge.id,
        declaredAmount: Number(receipt.declaredAmount),
        extractedAmount: receipt.extractedAmount === null ? null : Number(receipt.extractedAmount),
        reviewedAmount: Number(formatPaymentAmountCents(amountCents)),
      },
    });

    return { receiptId: receipt.id, status: "verified" as const, alreadyApplied: false, chargeId: charge.id };
  });
}
