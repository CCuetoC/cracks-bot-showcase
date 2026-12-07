import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { scheduleExceptions, trainingGroupSchedules, trainingSessions } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { requireAcademyAccess } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/schedules";

export const runtime = "nodejs";

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const exceptionSchema = z.object({
  academyId: z.string().uuid(),
  scheduleId: z.string().uuid(),
  exceptionDate: z.string().refine(isIsoDate),
  type: z.enum(["cancelled", "rescheduled"]),
  replacementDate: z.string().refine(isIsoDate).nullable().optional(),
  startTime: z.string().regex(timePattern).nullable().optional(),
  endTime: z.string().regex(timePattern).nullable().optional(),
  location: z.string().trim().max(160).nullable().optional(),
  reason: z.string().trim().max(500).nullable().optional(),
}).superRefine((value, context) => {
  if (value.type === "rescheduled" && !value.replacementDate) {
    context.addIssue({ code: "custom", message: "Una reprogramación requiere replacementDate.", path: ["replacementDate"] });
  }
  if (value.startTime && value.endTime && value.startTime >= value.endTime) {
    context.addIssue({ code: "custom", message: "La hora final debe ser posterior a la inicial.", path: ["endTime"] });
  }
});

const deleteSchema = z.object({ academyId: z.string().uuid(), id: z.string().uuid() });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const academyId = params.get("academyId");
  if (!academyId || !z.string().uuid().safeParse(academyId).success) return Response.json({ error: "academyId debe ser un UUID válido." }, { status: 400 });
  const access = await requireAcademyAccess(academyId, ["academy_owner", "academy_admin", "viewer"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const rows = await getDb().select().from(scheduleExceptions).where(eq(scheduleExceptions.academyId, academyId));
  return Response.json({ ok: true, exceptions: rows });
}

export async function POST(request: Request) {
  const parsed = exceptionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "La excepción no es válida.", details: parsed.error.flatten() }, { status: 400 });
  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const db = getDb();
  try {
    const [schedule] = await db.select({ id: trainingGroupSchedules.id }).from(trainingGroupSchedules).where(and(eq(trainingGroupSchedules.id, parsed.data.scheduleId), eq(trainingGroupSchedules.academyId, parsed.data.academyId), eq(trainingGroupSchedules.isActive, true))).limit(1);
    if (!schedule) return Response.json({ error: "El horario no pertenece a la academia." }, { status: 404 });
    const [exception] = await db.insert(scheduleExceptions).values({ ...parsed.data, createdByUserId: access.actor.userId }).onConflictDoUpdate({ target: [scheduleExceptions.academyId, scheduleExceptions.scheduleId, scheduleExceptions.exceptionDate], set: { ...parsed.data, createdByUserId: access.actor.userId } }).returning();

    // An exception can be created after sessions were already generated. Keep
    // the persisted session state aligned so the dashboard and attendance
    // cannot operate on the cancelled/rescheduled occurrence.
    await db
      .update(trainingSessions)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(trainingSessions.academyId, parsed.data.academyId),
          eq(trainingSessions.scheduleId, schedule.id),
          eq(trainingSessions.sessionDate, parsed.data.exceptionDate),
          eq(trainingSessions.status, "scheduled"),
        ),
      );

    await writeAuditLog({ scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId, action: "schedule.exception_created", entityType: "schedule_exception", entityId: exception?.id, metadata: { type: parsed.data.type, exceptionDate: parsed.data.exceptionDate } });
    return Response.json({ ok: true, exception }, { status: 201 });
  } catch (error) {
    console.error("Schedule exception creation failed", error);
    return Response.json({ error: "No se pudo guardar la excepción." }, { status: 409 });
  }
}

export async function DELETE(request: Request) {
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Se necesitan id y academyId válidos." }, { status: 400 });
  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const [deleted] = await getDb().delete(scheduleExceptions).where(and(eq(scheduleExceptions.id, parsed.data.id), eq(scheduleExceptions.academyId, parsed.data.academyId))).returning({ id: scheduleExceptions.id });
  if (!deleted) return Response.json({ error: "Excepción no encontrada." }, { status: 404 });
  await writeAuditLog({ scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId, action: "schedule.exception_deleted", entityType: "schedule_exception", entityId: deleted.id });
  return Response.json({ ok: true, id: deleted.id });
}
