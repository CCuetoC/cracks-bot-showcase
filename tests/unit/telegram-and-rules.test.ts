import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { can, canAccessAcademyDashboard, canAccessPlatformDashboard } from "@/lib/auth/roles";
import { canAccessAcademy as canAccessAcademySession } from "@/lib/auth/session";
import { isAcademyAccessBlocked } from "@/lib/auth/academy-status";
import { getVoucherImageRetentionCutoff, VOUCHER_IMAGE_RETENTION_DAYS } from "@/lib/payments/retention";
import {
  dateIsPlausible,
  decideVoucherPayment,
  isSupportedVoucherCurrency,
  normalizeOperationNumber,
  parseOperationDate,
} from "@/lib/payments/decision";
import { MAX_PAYMENT_IMAGE_BYTES, validatePaymentImage } from "@/lib/payments/validation";
import { rateLimit } from "@/lib/security/rate-limit";
import { claimReplay } from "@/lib/security/replay";
import { isoWeekday, isIsoDate } from "@/lib/schedules";
import {
  canShowTelegramMenu,
  telegramAccessRestrictionMessage,
  type TelegramAccessRecord,
} from "@/lib/telegram/access-policy";
import { validateTelegramWebAppInitData } from "@/lib/telegram/web-app";
import { getTelegramWebhookAuthResponse, validateTelegramWebhookSecret } from "@/lib/telegram/webhook-auth";

process.env.TELEGRAM_BOT_TOKEN = "unit-test-telegram-token";

function initData(authDate: number, hashOverride?: string) {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: "unit-query",
    user: JSON.stringify({ id: 1001, first_name: "Usuario" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN!).update("WebAppData").digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  params.set("hash", hashOverride ?? hash);
  return params.toString();
}

test("valida HMAC de initData contra un vector fijo calculado de forma independiente", () => {
  process.env.TELEGRAM_BOT_TOKEN = "123456:TEST_TOKEN";
  const params = new URLSearchParams({
    auth_date: "1700000000",
    query_id: "independent-test",
    user: JSON.stringify({ id: 1001, first_name: "Test" }),
    hash: "3fd7da9ff90f0061cf8c2a7b6c893290a9ffa68a7193fd870a5a40c757e4143e",
  });

  assert.equal(validateTelegramWebAppInitData(params.toString(), { maxAgeSeconds: 2_000_000_000 }).id, 1001);
  params.set("user", JSON.stringify({ id: 1002, first_name: "Test" }));
  assert.throws(
    () => validateTelegramWebAppInitData(params.toString(), { maxAgeSeconds: 2_000_000_000 }),
    /signature mismatch/,
  );
});

test("Telegram webhook falla cerrado sin secreto y compara correctamente el encabezado", () => {
  assert.equal(validateTelegramWebhookSecret(undefined, "anything"), "configuration_missing");
  assert.equal(validateTelegramWebhookSecret("  ", "anything"), "configuration_missing");
  assert.equal(validateTelegramWebhookSecret("qa-secret", null), "unauthorized");
  assert.equal(validateTelegramWebhookSecret("qa-secret", "wrong"), "unauthorized");
  assert.equal(validateTelegramWebhookSecret(" qa-secret ", "qa-secret"), null);
  assert.equal(getTelegramWebhookAuthResponse(undefined, "qa-secret")?.status, 503);
  assert.equal(getTelegramWebhookAuthResponse("qa-secret", null)?.status, 401);
  assert.equal(getTelegramWebhookAuthResponse("qa-secret", "wrong")?.status, 401);
  assert.equal(getTelegramWebhookAuthResponse("qa-secret", "qa-secret"), null);
});

test("valida initData de Telegram y rechaza firma inválida o expirada", () => {
  const valid = validateTelegramWebAppInitData(initData(Math.floor(Date.now() / 1000)), { maxAgeSeconds: 600 });
  assert.equal(valid.id, 1001);
  assert.throws(() => validateTelegramWebAppInitData(initData(Math.floor(Date.now() / 1000) - 601), { maxAgeSeconds: 600 }), /Expired/);
  assert.throws(() => validateTelegramWebAppInitData(initData(Math.floor(Date.now() / 1000) + 61), { maxAgeSeconds: 600 }), /Expired/);
  assert.throws(() => validateTelegramWebAppInitData(initData(Math.floor(Date.now() / 1000), "0".repeat(64)), { maxAgeSeconds: 600 }), /signature/);
});

test("rechaza initData de Telegram incompleto antes de validar acceso", () => {
  assert.throws(
    () => validateTelegramWebAppInitData(`auth_date=${Math.floor(Date.now() / 1000)}&user=%7B%22id%22%3A1001%7D`),
    /Invalid Telegram Web App init data/,
  );
});

test("solo muestra el menú de Telegram a cuentas con acceso", () => {
  assert.equal(canShowTelegramMenu({ academies: [] }), false);
  assert.equal(canShowTelegramMenu({ academies: [], platformRole: null }), false);
  assert.equal(canShowTelegramMenu({ academies: [{ academyId: "academy-1" }] }), true);
  assert.equal(canShowTelegramMenu({ academies: [], platformRole: "platform_owner" }), true);
});

test("Telegram explica si el acceso está bloqueado por academia o por vínculo individual", () => {
  const record: TelegramAccessRecord = {
    academyId: "academy-1",
    academyName: "Academia Piloto A",
    academyStatus: "suspended",
    membershipStatus: "active",
    bindingActive: true,
    role: "guardian",
  };

  assert.equal(
    telegramAccessRestrictionMessage([record]),
    "El acceso a la academia «Academia Piloto A» está temporalmente suspendido. Las funciones del bot no están disponibles por ahora. Contacta a la administración para más información.",
  );
  assert.match(
    telegramAccessRestrictionMessage([{ ...record, academyStatus: "archived" }]) ?? "",
    /la academia «Academia Piloto A» está archivada y sus funciones no están disponibles en Telegram/,
  );
  assert.match(
    telegramAccessRestrictionMessage([{ ...record, academyStatus: "active", membershipStatus: "suspended" }]) ?? "",
    /Tu acceso en la academia «Academia Piloto A» está pausado/,
  );
  assert.match(
    telegramAccessRestrictionMessage([{ ...record, academyStatus: "active", membershipStatus: "revoked" }]) ?? "",
    /Tu vinculación con la academia «Academia Piloto A» ya no está activa/,
  );
  assert.match(
    telegramAccessRestrictionMessage([{ ...record, academyStatus: "active", bindingActive: false }]) ?? "",
    /Tu vinculación con la academia «Academia Piloto A» ya no está activa/,
  );
  assert.equal(telegramAccessRestrictionMessage([]), null);
  assert.equal(
    telegramAccessRestrictionMessage([{ ...record, role: "coach", academyStatus: "active" }]),
    null,
  );
});

test("bloquea replay del mismo evento de escritura durante su ventana", () => {
  const key = `unit-replay-${Date.now()}`;
  assert.equal(claimReplay(key, 1000), true);
  assert.equal(claimReplay(key, 1000), false);
});

test("decide autoaplicación solo con voucher exacto, operación única y un cargo", () => {
  const now = new Date();
  const verification = {
    isVoucher: true,
    amount: 180,
    currency: "PEN",
    operationNumber: "OP-123",
    operationDate: now.toISOString(),
    recipient: "Academia",
    sender: "Familia",
    confidence: 0.95,
    reason: "ok",
  };
  const accepted = decideVoucherPayment({ verification, declaredAmount: 180, operationDate: now, duplicateOperation: false, matchingChargeCount: 1 });
  assert.deepEqual(accepted, { autoApply: true, status: "verified", reason: null });
  assert.equal(decideVoucherPayment({ verification: { ...verification, amount: 200 }, declaredAmount: 180, operationDate: now, duplicateOperation: false, matchingChargeCount: 1 }).autoApply, false);
  assert.equal(decideVoucherPayment({ verification, declaredAmount: 180, operationDate: now, duplicateOperation: true, matchingChargeCount: 1 }).reason, "El número de operación requiere revisión por posible duplicidad.");
  assert.equal(decideVoucherPayment({ verification, declaredAmount: 180, operationDate: now, duplicateOperation: false, matchingChargeCount: 0 }).autoApply, false);
  assert.equal(decideVoucherPayment({ verification: { ...verification, currency: " usd " }, declaredAmount: 180, operationDate: now, duplicateOperation: false, matchingChargeCount: 1 }).reason, "La moneda del voucher debe ser PEN.");
  assert.equal(decideVoucherPayment({ verification: { ...verification, currency: null }, declaredAmount: 180, operationDate: now, duplicateOperation: false, matchingChargeCount: 1 }).reason, "La moneda del voucher debe ser PEN.");
  assert.equal(decideVoucherPayment({ verification: { ...verification, operationNumber: "---" }, declaredAmount: 180, operationDate: now, duplicateOperation: false, matchingChargeCount: 1 }).reason, "No se pudo leer un número de operación único.");
});

test("normaliza moneda y número de operación para comparar vouchers", () => {
  assert.equal(isSupportedVoucherCurrency(" pen "), true);
  assert.equal(isSupportedVoucherCurrency("USD"), false);
  assert.equal(normalizeOperationNumber(" op-123 / 4 "), "OP1234");
  assert.equal(normalizeOperationNumber("---"), null);
});

test("mantiene reglas de aislamiento de tenant y fechas", () => {
  const actor = {
    userId: "user-1",
    fullName: "Owner",
    email: null,
    phone: null,
    platformRole: null,
    memberships: [{ academyId: "academy-a", academyName: "A", role: "academy_owner" as const }],
  };
  assert.equal(canAccessAcademySession(actor, "academy-a", ["academy_owner"]), true);
  assert.equal(canAccessAcademySession(actor, "academy-b", ["academy_owner"]), false);
  assert.equal(canAccessAcademySession({ ...actor, memberships: [{ ...actor.memberships[0], role: "coach" as const }] }, "academy-a", ["coach"]), false);
  assert.equal(isIsoDate("2026-09-15"), true);
  assert.equal(isIsoDate("15-09-2026"), false);
  assert.equal(isoWeekday(new Date("2026-09-14T00:00:00Z")), 1);
});

test("aplica permisos por rol y no confunde soporte de plataforma con administración", () => {
  assert.equal(can("manageAttendance", "coach"), false);
  assert.equal(can("viewDashboard", "coach"), false);
  assert.equal(can("manageBilling", "coach"), false);
  assert.equal(can("reviewPayments", "finance"), true);
  assert.equal(canAccessAcademyDashboard("viewer"), true);
  assert.equal(canAccessAcademyDashboard("coach"), false);
  assert.equal(canAccessAcademyDashboard(null), false);
  assert.equal(canAccessPlatformDashboard("platform_owner"), true);
  assert.equal(canAccessPlatformDashboard("platform_support"), false);
});

test("bloquea operación para academias suspendidas o archivadas", () => {
  assert.equal(isAcademyAccessBlocked("trialing"), false);
  assert.equal(isAcademyAccessBlocked("active"), false);
  assert.equal(isAcademyAccessBlocked("suspended"), true);
  assert.equal(isAcademyAccessBlocked("archived"), true);
});

test("retiene las imágenes de vouchers durante 45 días", () => {
  const now = new Date("2026-10-01T00:00:00.000Z");
  assert.equal(VOUCHER_IMAGE_RETENTION_DAYS, 45);
  assert.equal(getVoucherImageRetentionCutoff(now).toISOString(), "2026-08-17T00:00:00.000Z");
});

test("aplica rate limit determinista y devuelve retry-after cuando se excede", () => {
  const key = `unit-rate-limit-${Date.now()}`;
  const first = rateLimit({ key, limit: 2, windowMs: 10_000 });
  const second = rateLimit({ key, limit: 2, windowMs: 10_000 });
  const third = rateLimit({ key, limit: 2, windowMs: 10_000 });

  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);
  assert.equal(third.allowed, false);
  assert.equal(third.remaining, 0);
  assert.ok(third.retryAfterSeconds >= 1);
});

test("rechaza fechas y confianza que no permiten autoaplicar un voucher", () => {
  const now = new Date("2026-09-16T12:00:00.000Z");
  const verification = {
    isVoucher: true,
    amount: 180,
    currency: "PEN",
    operationNumber: "OP-123",
    operationDate: now.toISOString(),
    recipient: "Academia",
    sender: "Familia",
    confidence: 0.95,
    reason: "ok",
  };

  assert.equal(dateIsPlausible(new Date("2026-06-17T12:00:00.000Z"), now.getTime()), false);
  assert.equal(dateIsPlausible(new Date("2026-09-17T12:01:00.000Z"), now.getTime()), false);
  assert.equal(parseOperationDate("not-a-date"), null);
  assert.equal(
    decideVoucherPayment({
      verification: { ...verification, confidence: 0.79 },
      declaredAmount: 180,
      operationDate: now,
      duplicateOperation: false,
      matchingChargeCount: 1,
    }).status,
    "needs_review",
  );
  assert.equal(
    decideVoucherPayment({
      verification,
      declaredAmount: 180,
      operationDate: now,
      duplicateOperation: false,
      matchingChargeCount: 2,
    }).reason,
    "Hay más de un cargo compatible; requiere revisión.",
  );
});

test("aplica el límite y los tipos permitidos para vouchers desde cualquier canal", () => {
  const valid = validatePaymentImage({ bytes: new Uint8Array([1, 2, 3]), mimeType: "image/PNG" });
  assert.equal(valid.mimeType, "image/png");
  assert.throws(
    () => validatePaymentImage({ bytes: new Uint8Array(MAX_PAYMENT_IMAGE_BYTES + 1), mimeType: "image/png" }),
    /PAYMENT_IMAGE_SIZE_INVALID/,
  );
  assert.throws(
    () => validatePaymentImage({ bytes: new Uint8Array([1]), mimeType: "image/svg+xml" }),
    /PAYMENT_IMAGE_TYPE_INVALID/,
  );
});
