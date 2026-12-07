import assert from "node:assert/strict";
import test from "node:test";
import { formatPaymentAmountCents, isValidPaymentAmount, parsePaymentAmountCents } from "@/lib/payments/amount";

test("parsea montos decimales a centavos sin tolerancia de punto flotante", () => {
  assert.equal(parsePaymentAmountCents("180"), 18000);
  assert.equal(parsePaymentAmountCents("180.5"), 18050);
  assert.equal(parsePaymentAmountCents("0.01"), 1);
  assert.equal(formatPaymentAmountCents(18050), "180.50");
});

test("exige monto positivo con máximo dos decimales y precisión compatible con el esquema", () => {
  for (const amount of ["0", "0.00", "-1", "1.001", "1e2", "100000000", "01.00", ""]) {
    assert.equal(isValidPaymentAmount(amount), false, `No debe aceptar ${JSON.stringify(amount)}`);
  }
  assert.equal(isValidPaymentAmount("0.01"), true);
  assert.equal(isValidPaymentAmount("99999999.99"), true);
});
