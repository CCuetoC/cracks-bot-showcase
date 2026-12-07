import assert from "node:assert/strict";
import test from "node:test";
import { config } from "dotenv";
import { neon } from "@neondatabase/serverless";

config({ path: process.env.INTEGRATION_ENV_FILE ?? ".env.integration.local" });

const requiredMigrations = [
  {
    label: "0008",
    hash: "b87ea128f01f0fbf61d05fe72ebad63cc55b0119616a6ae48af8961b251525b5",
  },
  {
    label: "0009",
    hash: "ed40d6fee3c5423ea62b0d4af4bff821216463140c13b267961d67dc0e2ea7ea",
  },
  {
    label: "0010",
    hash: "ddae9cfdda88f817da36d6992f1dd5fb54b3e29b44ded4530a92c94f62415849",
  },
];
const integrationEnabled = process.env.RUN_INTEGRATION_TESTS === "true";
const databaseUrl = process.env.INTEGRATION_DATABASE_URL;

test("verifica el esquema y seed de una rama Neon de prueba", { skip: !integrationEnabled }, async () => {
  assert.ok(databaseUrl, "INTEGRATION_DATABASE_URL es obligatorio para las pruebas de integración");

  const sql = neon(databaseUrl);
  const [counts] = await sql`
    SELECT
      (SELECT count(*)::int FROM academies) AS academies,
      (SELECT count(*)::int FROM academy_memberships) AS memberships,
      (SELECT count(*)::int FROM training_groups) AS groups,
      (SELECT count(*)::int FROM athletes) AS athletes,
      (SELECT count(*)::int FROM enrollments) AS enrollments,
      (SELECT count(*)::int FROM billing_charges) AS charges,
      (SELECT count(*)::int FROM academy_invitations WHERE status = 'pending') AS pending_invitations
  `;

  for (const [name, value] of Object.entries(counts)) {
    assert.ok(Number(value) > 0, `El seed debe tener al menos un registro en ${name}`);
  }

  for (const migrationDefinition of requiredMigrations) {
    const [migration] = await sql`
      SELECT count(*)::int AS count
      FROM drizzle.__drizzle_migrations
      WHERE hash = ${migrationDefinition.hash}
    `;
    assert.equal(Number(migration.count), 1, `La migración ${migrationDefinition.label} debe estar registrada`);
  }

  const [exceptionTable] = await sql`
    SELECT count(*)::int AS count
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'schedule_exceptions'
  `;
  assert.equal(Number(exceptionTable.count), 1, "Debe existir schedule_exceptions");

  const [nullableEmail] = await sql`
    SELECT is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'academy_invitations'
      AND column_name = 'email'
  `;
  assert.equal(nullableEmail.is_nullable, "YES", "email debe permitir invitaciones Telegram sin correo");

  const [enrollmentColumns] = await sql`
    SELECT
      count(*) FILTER (WHERE column_name = 'status')::int AS status,
      count(*) FILTER (WHERE column_name = 'paused_at')::int AS paused_at,
      count(*) FILTER (WHERE column_name = 'ended_at')::int AS ended_at,
      count(*) FILTER (WHERE column_name = 'is_active')::int AS legacy_is_active
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'enrollments'
  `;
  assert.equal(Number(enrollmentColumns.status), 1, "Las matrículas deben tener estado explícito");
  assert.equal(Number(enrollmentColumns.paused_at), 1, "Las matrículas deben guardar cuándo se pausaron");
  assert.equal(Number(enrollmentColumns.ended_at), 1, "Las matrículas deben guardar la fecha de baja");
  assert.equal(Number(enrollmentColumns.legacy_is_active), 0, "No debe quedar la bandera antigua de matrícula");

  const [telegramPeriodStep] = await sql`
    SELECT count(*)::int AS count
    FROM pg_enum enum_value
    INNER JOIN pg_type enum_type ON enum_type.oid = enum_value.enumtypid
    WHERE enum_type.typname = 'telegram_flow_step'
      AND enum_value.enumlabel = 'select_billing_period'
  `;
  assert.equal(Number(telegramPeriodStep.count), 1, "Telegram debe tener un paso explícito para elegir el periodo con saldo abierto");

  const [guardianColumns] = await sql`
    SELECT
      count(*) FILTER (WHERE column_name = 'is_active')::int AS is_active,
      count(*) FILTER (WHERE column_name = 'unlinked_at')::int AS unlinked_at
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'guardian_athletes'
  `;
  assert.equal(Number(guardianColumns.is_active), 1, "Los vínculos familiares deben poder revocarse sin borrarlos");
  assert.equal(Number(guardianColumns.unlinked_at), 1, "Los vínculos familiares deben registrar cuándo se retiraron");

  const [openEnrollmentIndex] = await sql`
    SELECT count(*)::int AS count
    FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'enrollments_one_open_per_athlete_group_unique'
  `;
  assert.equal(Number(openEnrollmentIndex.count), 1, "Debe existir unicidad parcial para una matrícula abierta por grupo");
});
