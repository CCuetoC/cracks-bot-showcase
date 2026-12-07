import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { billingCharges, athletes, enrollments } from "@/db/schema";
import { generateMonthlyCharges, getAcademyDebtReport } from "@/lib/academy/queries";
import { writeAuditLog } from "@/lib/audit";
import { requireAcademyAccess } from "@/lib/auth/session";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const runtime = "nodejs";

const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const createSchema = z.object({
  academyId: z.string().uuid(),
  billingPeriod: period,
  athleteId: z.string().uuid().optional(),
  amount: z.coerce.number().positive().max(100000).optional(),
  dueDate: z.string().date().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
const patchSchema = z.object({
  academyId: z.string().uuid(),
  id: z.string().uuid(),
  amount: z.coerce.number().positive().max(100000).optional(),
  paidAmount: z.coerce.number().min(0).max(100000).optional(),
  status: z.enum(["pending", "partial", "paid", "overdue", "waived", "cancelled"]).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("academyId");
  const context = requested ? null : await resolveAcademyContext();
  const academyId = requested ?? context?.academy.id;
  if (!academyId || !z.string().uuid().safeParse(academyId).success) {
    return Response.json({ error: "academyId debe ser un UUID válido." }, { status: 400 });
  }
  const access = await requireAcademyAccess(academyId, ["academy_owner", "academy_admin", "finance", "viewer"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  try {
    return Response.json({ ok: true, charges: await getAcademyDebtReport(academyId) });
  } catch (error) {
    console.error("Billing charge listing failed", error);
    return Response.json({ error: "No se pudieron cargar los cargos." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "El cargo no tiene el formato esperado.", details: parsed.error.flatten() }, { status: 400 });
  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin", "finance"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    if (!parsed.data.athleteId) {
      const result = await generateMonthlyCharges({ academyId: parsed.data.academyId, billingPeriod: parsed.data.billingPeriod, createdByUserId: access.actor.userId });
      await writeAuditLog({ scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId, action: "billing.charges_generated", entityType: "billing_charge", metadata: { ...result, billingPeriod: parsed.data.billingPeriod } });
      return Response.json({ ok: true, mode: "generate", ...result }, { status: 201 });
    }
    if (parsed.data.amount === undefined || !parsed.data.dueDate) {
      return Response.json({ error: "Un cargo individual requiere amount y dueDate." }, { status: 400 });
    }
    const [activeEnrollment] = await getDb().select({ id: enrollments.id }).from(enrollments)
      .innerJoin(athletes, and(eq(athletes.id, enrollments.athleteId), eq(athletes.academyId, parsed.data.academyId), eq(athletes.isActive, true)))
      .where(and(eq(enrollments.academyId, parsed.data.academyId), eq(enrollments.athleteId, parsed.data.athleteId), eq(enrollments.status, "active")))
      .limit(1);
    if (!activeEnrollment) return Response.json({ error: "Solo se pueden generar cargos para atletas con matrícula activa." }, { status: 409 });
    const [charge] = await getDb().insert(billingCharges).values({ academyId: parsed.data.academyId, athleteId: parsed.data.athleteId, enrollmentId: activeEnrollment.id, billingPeriod: parsed.data.billingPeriod, dueDate: parsed.data.dueDate, amount: parsed.data.amount.toFixed(2), notes: parsed.data.notes ?? null, createdByUserId: access.actor.userId }).returning();
    await writeAuditLog({ scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId, action: "billing.charge_created", entityType: "billing_charge", entityId: charge?.id });
    return Response.json({ ok: true, charge }, { status: 201 });
  } catch (error) {
    console.error("Billing charge creation failed", error);
    return Response.json({ error: "No se pudo crear el cargo. Revisa si ya existe para ese periodo." }, { status: 409 });
  }
}

export async function PATCH(request: Request) {
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "La actualización del cargo no es válida.", details: parsed.error.flatten() }, { status: 400 });
  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin", "finance"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const { id, academyId, amount, paidAmount, status, notes } = parsed.data;
  const changes = {
    ...(amount === undefined ? {} : { amount: amount.toFixed(2) }),
    ...(paidAmount === undefined ? {} : { paidAmount: paidAmount.toFixed(2) }),
    ...(status === undefined ? {} : { status }),
    ...(notes === undefined ? {} : { notes }),
    updatedAt: new Date(),
  };
  try {
    const [charge] = await getDb().update(billingCharges).set(changes).where(and(eq(billingCharges.id, id), eq(billingCharges.academyId, academyId))).returning();
    if (!charge) return Response.json({ error: "Cargo no encontrado." }, { status: 404 });
    await writeAuditLog({ scope: "academy", academyId, actorUserId: access.actor.userId, action: "billing.charge_updated", entityType: "billing_charge", entityId: charge.id, metadata: { changedFields: Object.keys(changes) } });
    return Response.json({ ok: true, charge });
  } catch (error) {
    console.error("Billing charge update failed", error);
    return Response.json({ error: "No se pudo actualizar el cargo." }, { status: 409 });
  }
}
