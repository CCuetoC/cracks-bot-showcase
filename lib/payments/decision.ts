import type { VoucherVerification } from "@/lib/ai/verify-voucher";

export function normalizeOperationNumber(value: string | null | undefined) {
  return value?.replace(/[^a-z0-9]/gi, "").toUpperCase() || null;
}

export function normalizeVoucherCurrency(value: string | null | undefined) {
  const normalized = value?.trim().toUpperCase() ?? "";
  return normalized || null;
}

export function isSupportedVoucherCurrency(value: string | null | undefined) {
  return normalizeVoucherCurrency(value) === "PEN";
}

export function parseOperationDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function dateIsPlausible(value: Date | null, now = Date.now()) {
  return Boolean(
    value &&
      value.getTime() <= now + 24 * 60 * 60 * 1000 &&
      value.getTime() >= now - 90 * 24 * 60 * 60 * 1000,
  );
}

export function amountMatches(left: number | null, right: number) {
  return left !== null && Math.abs(left - right) < 0.01;
}

export function decideVoucherPayment(input: {
  verification: VoucherVerification;
  declaredAmount: number;
  operationDate: Date | null;
  duplicateOperation: boolean;
  matchingChargeCount: number;
}) {
  const { verification } = input;
  const currency = normalizeVoucherCurrency(verification.currency);
  const hasOperationNumber = Boolean(normalizeOperationNumber(verification.operationNumber));
  const reason = !verification.isVoucher
    ? "La imagen no parece ser un comprobante válido."
    : !isSupportedVoucherCurrency(currency)
      ? "La moneda del voucher debe ser PEN."
    : !amountMatches(verification.amount, input.declaredAmount)
      ? "El monto del voucher no coincide con el monto declarado."
      : !hasOperationNumber
        ? "No se pudo leer un número de operación único."
        : !dateIsPlausible(input.operationDate)
          ? "La fecha del voucher no pudo validarse o está fuera del periodo permitido."
          : verification.confidence < 0.8
            ? "La confianza de la extracción automática es menor al umbral."
            : input.duplicateOperation
              ? "El número de operación requiere revisión por posible duplicidad."
              : input.matchingChargeCount === 0
                ? "No existe un único cargo vigente con el saldo exacto."
                : input.matchingChargeCount > 1
                  ? "Hay más de un cargo compatible; requiere revisión."
                  : null;
  const autoApply = reason === null && input.matchingChargeCount === 1;
  return {
    autoApply,
    status: autoApply ? ("verified" as const) : ("needs_review" as const),
    reason: autoApply ? null : reason,
  };
}
