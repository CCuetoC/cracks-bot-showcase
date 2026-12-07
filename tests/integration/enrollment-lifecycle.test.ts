import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { config } from "dotenv";
import { neonConfig, Pool } from "@neondatabase/serverless";
import ws from "ws";

config({ path: process.env.INTEGRATION_ENV_FILE ?? ".env.integration.local" });
neonConfig.webSocketConstructor = ws;

const integrationEnabled = process.env.RUN_INTEGRATION_TESTS === "true";
const databaseUrl = process.env.INTEGRATION_DATABASE_URL;

test("prueba pausas, bajas, reingresos y acceso familiar dentro de una transacción revertida", { skip: !integrationEnabled }, async () => {
  assert.ok(databaseUrl, "INTEGRATION_DATABASE_URL es obligatorio para las pruebas de integración");
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  const suffix = randomUUID();
  const ownerId = randomUUID();
  const guardianUserId = randomUUID();
  const academyId = randomUUID();
  const ownerMembershipId = randomUUID();
  const guardianMembershipId = randomUUID();
  const guardianProfileId = randomUUID();
  const groupId = randomUUID();
  const secondGroupId = randomUUID();
  const firstAthleteId = randomUUID();
  const secondAthleteId = randomUUID();
  const enrollmentId = randomUUID();
  const pausedEnrollmentId = randomUUID();
  const bindingId = randomUUID();
  const chargeId = randomUUID();

  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO users (id, full_name, email) VALUES ($1, $2, $3), ($4, $5, $6)", [
      ownerId, "QA Owner", `owner-${suffix}@example.invalid`,
      guardianUserId, "QA Guardian", `guardian-${suffix}@example.invalid`,
    ]);
    await client.query("INSERT INTO academies (id, legal_name, display_name, slug, created_by_user_id) VALUES ($1, $2, $3, $4, $5)", [
      academyId, `QA Lifecycle ${suffix}`, `QA Lifecycle ${suffix}`, `qa-${suffix}`, ownerId,
    ]);
    await client.query("INSERT INTO academy_memberships (id, academy_id, user_id, role, status) VALUES ($1, $2, $3, 'academy_owner', 'active'), ($4, $2, $5, 'guardian', 'active')", [
      ownerMembershipId, academyId, ownerId, guardianMembershipId, guardianUserId,
    ]);
    await client.query("INSERT INTO training_groups (id, academy_id, name, category, monthly_fee) VALUES ($1, $2, $3, 'QA', '180.00'), ($4, $2, $5, 'QA', '140.00')", [groupId, academyId, `QA Group ${suffix}`, secondGroupId, `QA Group Two ${suffix}`]);
    await client.query("INSERT INTO athletes (id, academy_id, first_name, last_name, created_by_user_id) VALUES ($1, $2, 'Synthetic', 'One', $4), ($3, $2, 'Synthetic', 'Two', $4)", [firstAthleteId, academyId, secondAthleteId, ownerId]);
    await client.query("INSERT INTO guardian_profiles (id, academy_id, user_id, membership_id) VALUES ($1, $2, $3, $4)", [guardianProfileId, academyId, guardianUserId, guardianMembershipId]);
    await client.query("INSERT INTO guardian_athletes (academy_id, guardian_profile_id, athlete_id) VALUES ($1, $2, $3), ($1, $2, $4)", [academyId, guardianProfileId, firstAthleteId, secondAthleteId]);
    await client.query("INSERT INTO telegram_bindings (id, academy_id, user_id, telegram_user_id, chat_id) VALUES ($1, $2, $3, $4, $4)", [bindingId, academyId, guardianUserId, suffix.slice(0, 32)]);
    await client.query("INSERT INTO enrollments (id, academy_id, athlete_id, group_id, monthly_fee, status) VALUES ($1, $2, $3, $4, '180.00', 'active'), ($5, $2, $3, $6, '140.00', 'paused')", [enrollmentId, academyId, firstAthleteId, groupId, pausedEnrollmentId, secondGroupId]);
    await client.query("INSERT INTO billing_charges (id, academy_id, athlete_id, enrollment_id, billing_period, due_date, amount, paid_amount, status, created_by_user_id) VALUES ($1, $2, $3, $4, '2020-01', '2020-01-31', '100.00', '20.00', 'partial', $5)", [chargeId, academyId, firstAthleteId, enrollmentId, ownerId]);

    await client.query("UPDATE enrollments SET status = 'paused', paused_at = now() WHERE id = $1", [enrollmentId]);
    const pausedRoster = await client.query("SELECT count(*)::int AS count FROM enrollments WHERE academy_id = $1 AND athlete_id = $2 AND status = 'active'", [academyId, firstAthleteId]);
    assert.equal(pausedRoster.rows[0].count, 0, "Una matrícula pausada sale del conjunto que genera clases y cargos nuevos");
    const pausedDebt = await client.query("SELECT amount::text, paid_amount::text FROM billing_charges WHERE id = $1 AND status NOT IN ('paid', 'waived', 'cancelled')", [chargeId]);
    assert.deepEqual(pausedDebt.rows[0], { amount: "100.00", paid_amount: "20.00" }, "La deuda abierta sigue existiendo durante la pausa");

    await client.query("UPDATE enrollments SET status = 'active', paused_at = NULL WHERE id = $1", [enrollmentId]);
    await client.query("SAVEPOINT open_enrollment_unique");
    await assert.rejects(
      client.query("INSERT INTO enrollments (academy_id, athlete_id, group_id, monthly_fee, status) VALUES ($1, $2, $3, '180.00', 'paused')", [academyId, firstAthleteId, groupId]),
      /duplicate key|unique constraint/i,
      "No se permiten dos matrículas abiertas simultáneas del mismo atleta y grupo",
    );
    await client.query("ROLLBACK TO SAVEPOINT open_enrollment_unique");

    await client.query("UPDATE enrollments SET status = 'ended', ended_at = CURRENT_DATE WHERE academy_id = $1 AND athlete_id = $2 AND status IN ('active', 'paused')", [academyId, firstAthleteId]);
    const endedEnrollmentCount = await client.query("SELECT count(*)::int AS count FROM enrollments WHERE academy_id = $1 AND athlete_id = $2 AND status = 'ended'", [academyId, firstAthleteId]);
    assert.equal(endedEnrollmentCount.rows[0].count, 2, "La baja cierra todas las matrículas activas y pausadas del atleta, también entre grupos");
    await client.query("UPDATE athletes SET is_active = false WHERE id = $1", [firstAthleteId]);
    const newEnrollmentId = randomUUID();
    await client.query("INSERT INTO enrollments (id, academy_id, athlete_id, group_id, monthly_fee, status) VALUES ($1, $2, $3, $4, '130.00', 'active')", [newEnrollmentId, academyId, firstAthleteId, groupId]);
    await client.query("UPDATE athletes SET is_active = true WHERE id = $1", [firstAthleteId]);
    const cycles = await client.query("SELECT count(*)::int AS count FROM enrollments WHERE academy_id = $1 AND athlete_id = $2 AND group_id = $3", [academyId, firstAthleteId, groupId]);
    assert.equal(cycles.rows[0].count, 2, "El reingreso conserva el ciclo anterior y crea otro");
    const duplicateCharge = await client.query("INSERT INTO billing_charges (academy_id, athlete_id, enrollment_id, billing_period, due_date, amount, created_by_user_id) VALUES ($1, $2, $3, '2020-01', '2020-01-31', '130.00', $4) ON CONFLICT (academy_id, athlete_id, billing_period) DO NOTHING RETURNING id", [academyId, firstAthleteId, newEnrollmentId, ownerId]);
    assert.equal(duplicateCharge.rows.length, 0, "El reingreso no duplica el cargo histórico del mismo periodo");

    await client.query("UPDATE academy_memberships SET status = 'suspended' WHERE id = $1", [guardianMembershipId]);
    const suspendedAccess = await client.query("SELECT m.status AS membership_status, count(ga.id)::int AS links, bool_and(tb.is_active) AS telegram_binding_active FROM academy_memberships m JOIN guardian_profiles gp ON gp.membership_id = m.id JOIN guardian_athletes ga ON ga.guardian_profile_id = gp.id AND ga.is_active = true JOIN telegram_bindings tb ON tb.academy_id = m.academy_id AND tb.user_id = m.user_id WHERE m.id = $1 GROUP BY m.status", [guardianMembershipId]);
    assert.deepEqual(suspendedAccess.rows[0], { membership_status: "suspended", links: 2, telegram_binding_active: true }, "La suspensión bloquea por estado sin cambiar vínculos ni historial");
    await client.query("UPDATE academy_memberships SET status = 'active' WHERE id = $1", [guardianMembershipId]);

    await client.query("UPDATE guardian_athletes SET is_active = false, unlinked_at = now() WHERE academy_id = $1 AND guardian_profile_id = $2 AND athlete_id = $3", [academyId, guardianProfileId, firstAthleteId]);
    const remainingLinks = await client.query("SELECT count(*)::int AS count FROM guardian_athletes WHERE academy_id = $1 AND guardian_profile_id = $2 AND is_active = true", [academyId, guardianProfileId]);
    assert.equal(remainingLinks.rows[0].count, 1, "Desvincular un atleta conserva el acceso a los otros hijos");
    await client.query("UPDATE guardian_athletes SET is_active = false, unlinked_at = now() WHERE academy_id = $1 AND guardian_profile_id = $2 AND athlete_id = $3", [academyId, guardianProfileId, secondAthleteId]);
    await client.query("UPDATE academy_memberships SET status = 'revoked' WHERE id = $1", [guardianMembershipId]);
    await client.query("UPDATE telegram_bindings SET is_active = false WHERE id = $1", [bindingId]);
    const revokedAccess = await client.query("SELECT m.status AS membership_status, count(*) FILTER (WHERE ga.is_active = true)::int AS active_links, bool_and(tb.is_active) AS telegram_binding_active FROM academy_memberships m JOIN guardian_profiles gp ON gp.membership_id = m.id JOIN guardian_athletes ga ON ga.guardian_profile_id = gp.id JOIN telegram_bindings tb ON tb.academy_id = m.academy_id AND tb.user_id = m.user_id WHERE m.id = $1 GROUP BY m.status", [guardianMembershipId]);
    assert.deepEqual(revokedAccess.rows[0], { membership_status: "revoked", active_links: 0, telegram_binding_active: false }, "Al retirar el último vínculo se revoca la membresía y el binding de Telegram");
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
    await pool.end();
  }
});
