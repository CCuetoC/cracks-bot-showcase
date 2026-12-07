import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import test from "node:test";
import { config } from "dotenv";
import { neonConfig, Pool, type PoolClient } from "@neondatabase/serverless";
import ws from "ws";
import { reviewPayment } from "@/lib/payments/service";

config({ path: process.env.INTEGRATION_ENV_FILE ?? ".env.integration.local" });
neonConfig.webSocketConstructor = ws;

const integrationEnabled = process.env.RUN_INTEGRATION_TESTS === "true";
const databaseUrl = process.env.INTEGRATION_DATABASE_URL;

test("serializa aprobaciones manuales y conserva la auditoría del monto aplicado", { skip: !integrationEnabled }, async () => {
  assert.ok(databaseUrl, "INTEGRATION_DATABASE_URL es obligatorio para las pruebas de integración");

  const previousDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl;
  const pool = new Pool({ connectionString: databaseUrl });
  let client: PoolClient | null = null;
  const suffix = randomUUID().replaceAll("-", "");
  const ownerId = randomUUID();
  const academyId = randomUUID();
  const athleteId = randomUUID();
  const competingChargeId = randomUUID();
  const partialChargeId = randomUUID();
  const competingReceiptIds = [randomUUID(), randomUUID()];
  const partialReceiptId = randomUUID();

  try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("INSERT INTO users (id, full_name, email) VALUES ($1, $2, $3)", [
      ownerId,
      "Synthetic QA Reviewer",
      `payment-review-${suffix}@example.invalid`,
    ]);
    await client.query(
      "INSERT INTO academies (id, legal_name, display_name, slug, created_by_user_id, status) VALUES ($1, $2, $2, $3, $4, 'active')",
      [academyId, `Synthetic Payment QA ${suffix}`, `payment-qa-${suffix}`, ownerId],
    );
    await client.query(
      "INSERT INTO athletes (id, academy_id, first_name, last_name, created_by_user_id) VALUES ($1, $2, 'Synthetic', 'Athlete', $3)",
      [athleteId, academyId, ownerId],
    );
    await client.query(
      "INSERT INTO billing_charges (id, academy_id, athlete_id, billing_period, due_date, amount, paid_amount, status, created_by_user_id) VALUES ($1, $2, $3, '2026-10', '2026-10-31', '100.00', '0.00', 'pending', $4), ($5, $2, $3, '2026-11', '2026-11-30', '100.00', '0.00', 'pending', $4)",
      [competingChargeId, academyId, athleteId, ownerId, partialChargeId],
    );
    await client.query(
      "INSERT INTO payment_receipts (id, academy_id, athlete_id, billing_period, declared_amount, extracted_amount, method, operation_number, status) VALUES ($1, $2, $3, '2026-10', '70.00', '70.00', 'yape', $4, 'needs_review'), ($5, $2, $3, '2026-10', '70.00', '70.00', 'yape', $6, 'needs_review'), ($7, $2, $3, '2026-11', '60.00', '50.00', 'plin', $8, 'needs_review')",
      [
        competingReceiptIds[0], academyId, athleteId, `QA${suffix}A`,
        competingReceiptIds[1], `QA${suffix}B`,
        partialReceiptId, `QA${suffix}C`,
      ],
    );
    await client.query(
      "INSERT INTO payment_receipts (academy_id, athlete_id, billing_period, declared_amount, method, operation_number, status) SELECT $1, $2, '2026-12', '1.00', 'yape', 'SYNTH-' || $3 || '-' || n, 'needs_review' FROM generate_series(1, 1200) AS n",
      [academyId, athleteId, suffix],
    );
    await client.query("COMMIT");
    await client.query("ANALYZE payment_receipts");

    const searchOperation = `SYNTH${suffix}900`;
    const planStartedAt = performance.now();
    const { rows: planRows } = await client.query(
      "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id FROM payment_receipts WHERE academy_id = $1 AND upper(regexp_replace(operation_number, '[^a-zA-Z0-9]', '', 'g')) = $2 AND id <> $3 LIMIT 1",
      [academyId, searchOperation, competingReceiptIds[0]],
    );
    const planElapsedMs = performance.now() - planStartedAt;
    const plan = planRows[0]["QUERY PLAN"][0];
    assert.ok(plan.Plan, "PostgreSQL debe devolver el plan de búsqueda sintética");
    assert.ok(Number.isFinite(plan["Execution Time"]));
    assert.ok(planElapsedMs > 0);

    const reviewDurationsMs: number[] = [];
    const competingResults = await Promise.allSettled(competingReceiptIds.map((receiptId) =>
      (async () => {
        const startedAt = performance.now();
        try {
          return await reviewPayment({
            academyId,
            receiptId,
            action: "approve",
            chargeId: competingChargeId,
            reviewedAmount: "70.00",
            reviewerUserId: ownerId,
          });
        } finally {
          reviewDurationsMs.push(performance.now() - startedAt);
        }
      })(),
    ));
    assert.equal(competingResults.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(competingResults.filter((result) => result.status === "rejected").length, 1);
    const competingFailure = competingResults.find((result) => result.status === "rejected");
    assert.ok(competingFailure && competingFailure.status === "rejected");
    assert.match(String(competingFailure.reason), /PAYMENT_AMOUNT_EXCEEDS_BALANCE/);

    const partialResults = await Promise.all([
      reviewPayment({
        academyId,
        receiptId: partialReceiptId,
        action: "approve",
        chargeId: partialChargeId,
        reviewedAmount: "25.00",
        reviewerUserId: ownerId,
      }),
      reviewPayment({
        academyId,
        receiptId: partialReceiptId,
        action: "approve",
        chargeId: partialChargeId,
        reviewedAmount: "25.00",
        reviewerUserId: ownerId,
      }),
    ]);
    assert.equal(partialResults.filter((result) => result.alreadyApplied).length, 1);
    assert.equal(partialResults.filter((result) => !result.alreadyApplied).length, 1);
    const retry = await reviewPayment({
      academyId,
      receiptId: partialReceiptId,
      action: "approve",
      chargeId: partialChargeId,
      reviewedAmount: "25.00",
      reviewerUserId: ownerId,
    });
    assert.equal(retry.alreadyApplied, true);

    const { rows: charges } = await client.query(
      "SELECT id, paid_amount::text AS paid_amount FROM billing_charges WHERE id = ANY($1::uuid[]) ORDER BY id",
      [[competingChargeId, partialChargeId]],
    );
    assert.equal(charges.length, 2);
    const { rows: totals } = await client.query(
      "SELECT billing_charge_id, sum(amount)::numeric(10,2)::text AS allocated FROM payment_allocations WHERE academy_id = $1 AND billing_charge_id = ANY($2::uuid[]) GROUP BY billing_charge_id",
      [academyId, [competingChargeId, partialChargeId]],
    );
    const allocationsByCharge = new Map(totals.map((row) => [row.billing_charge_id, row.allocated]));
    assert.equal(allocationsByCharge.get(competingChargeId), "70.00");
    assert.equal(allocationsByCharge.get(partialChargeId), "25.00");
    for (const charge of charges) {
      const allocated = Number(allocationsByCharge.get(charge.id) ?? "0");
      assert.ok(allocated <= 100, "Las asignaciones no deben superar el cargo");
      assert.equal(Number(charge.paid_amount), allocated, "El saldo y las asignaciones deben coincidir");
    }

    const { rows: partialReceipts } = await client.query(
      "SELECT status FROM payment_receipts WHERE id = $1",
      [partialReceiptId],
    );
    const partialReceipt = partialReceipts[0];
    assert.equal(partialReceipt.status, "verified");
    const { rows: audits } = await client.query(
      "SELECT metadata FROM audit_logs WHERE academy_id = $1 AND entity_id = $2 AND action = 'payment.manually_applied'",
      [academyId, partialReceiptId],
    );
    assert.equal(audits.length, 1, "Los reintentos del mismo recibo no deben duplicar auditorías");
    assert.deepEqual(audits[0].metadata, {
      chargeId: partialChargeId,
      declaredAmount: 60,
      extractedAmount: 50,
      reviewedAmount: 25,
    });

    const planNode = plan.Plan["Plans"]?.[0] ?? plan.Plan;
    console.info("Synthetic QA payment measurements", {
      rowsInPlanFixture: 1203,
      duplicateSearchNode: planNode["Node Type"],
      duplicateSearchExecutionMs: plan["Execution Time"],
      duplicateSearchWallMs: Number(planElapsedMs.toFixed(2)),
      reviewPaymentCallWallMs: reviewDurationsMs.map((duration) => Number(duration.toFixed(2))),
    });
  } finally {
    let cleanupError: unknown;
    if (client) {
      try {
        await client.query("ROLLBACK").catch(() => undefined);
        await client.query("BEGIN");
        await client.query("DELETE FROM academies WHERE id = $1", [academyId]);
        await client.query("DELETE FROM users WHERE id = $1", [ownerId]);
        const { rows } = await client.query(
          "SELECT (SELECT count(*)::int FROM academies WHERE id = $1) AS academy_count, (SELECT count(*)::int FROM users WHERE id = $2) AS user_count",
          [academyId, ownerId],
        );
        assert.equal(rows[0].academy_count, 0, "La academia sintética debe limpiarse");
        assert.equal(rows[0].user_count, 0, "El usuario sintético debe limpiarse");
        await client.query("COMMIT");
      } catch (error) {
        cleanupError = error;
        await client.query("ROLLBACK").catch(() => undefined);
      }
      client.release();
    }
    await pool.end();
    if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDatabaseUrl;
    if (cleanupError) throw new Error("No se pudieron limpiar los fixtures sintéticos de Neon QA", { cause: cleanupError });
  }
});
