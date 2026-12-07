import assert from "node:assert/strict";
import test from "node:test";
import {
  academyStatusLabel,
  chargeStatusLabel,
  invitationStatusLabel,
  membershipStatusLabel,
  paymentStatusLabel,
  pluralize,
  roleLabel,
  sessionStatusLabel,
  subscriptionStatusLabel,
} from "@/lib/ui/copy";

test("traduce estados de producto sin exponer enums técnicos", () => {
  assert.equal(academyStatusLabel("trialing"), "En prueba");
  assert.equal(academyStatusLabel("suspended"), "Suspendida");
  assert.equal(subscriptionStatusLabel("past_due"), "Vencida");
  assert.equal(paymentStatusLabel("pending_review"), "Recibido · pendiente de revisión");
  assert.equal(paymentStatusLabel("needs_review"), "Requiere revisión adicional");
  assert.equal(chargeStatusLabel("overdue", 42), "Vencido · falta S/ 42.00");
  assert.equal(sessionStatusLabel("cancelled"), "Cancelada");
  assert.equal(sessionStatusLabel("rescheduled"), "Reprogramada");
  assert.equal(membershipStatusLabel("revoked"), "Revocado");
  assert.equal(invitationStatusLabel("expired"), "Vencida");
});

test("traduce roles y conserva un fallback seguro", () => {
  assert.equal(roleLabel("platform_owner"), "Propietario de la plataforma");
  assert.equal(roleLabel("academy_owner"), "Propietario de la academia");
  assert.equal(roleLabel("unknown_role"), "Miembro de la academia");
});

test("pluraliza conceptos visibles", () => {
  assert.equal(pluralize(1, "atleta"), "1 atleta");
  assert.equal(pluralize(2, "atleta"), "2 atletas");
  assert.equal(pluralize(2, "sesión"), "2 sesiones");
  assert.equal(pluralize(1, "familia", "familias"), "1 familia");
});
