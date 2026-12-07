const PAYMENT_AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/;

/** Parse a decimal currency amount without floating-point rounding. */
export function parsePaymentAmountCents(value: string | number | null | undefined) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  if (!PAYMENT_AMOUNT_PATTERN.test(normalized)) return null;

  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function isValidPaymentAmount(value: string) {
  const cents = parsePaymentAmountCents(value);
  return cents !== null && cents > 0;
}

export function formatPaymentAmountCents(cents: number) {
  return (cents / 100).toFixed(2);
}
