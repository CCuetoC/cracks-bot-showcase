import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { trainingGroupSchedules, trainingGroups } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { addUtcDays, isIsoDate, listSchedules, toIsoDate } from "@/lib/schedules";
import { requireAcademyAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

const scheduleFields = {
  academyId: z.string().uuid(),
  groupId: z.string().uuid(),
  dayOfWeek: z.number().int().min(1).max(7),
  startTime: z.string().regex(timePattern, "La hora inicial no es válida."),
  endTime: z.string().regex(timePattern, "La hora final no es válida."),
  location: z.string().trim().min(1).max(160),
  effectiveFrom: z.string().refine(isIsoDate, "La fecha inicial no es válida."),
  effectiveUntil: z
    .string()
    .refine(isIsoDate, "La fecha final no es válida.")
    .nullable()
    .optional(),
  createdByUserId: z.string().uuid().nullable().optional(),
};

const createScheduleSchema = z
  .object(scheduleFields)
  .refine((value) => value.startTime < value.endTime, {
    message: "La hora final debe ser posterior a la hora inicial.",
    path: ["endTime"],
  })
  .refine((value) => !value.effectiveUntil || value.effectiveUntil >= value.effectiveFrom, {
    message: "La vigencia final no puede ser anterior a la inicial.",
    path: ["effectiveUntil"],
  });

const updateScheduleSchema = z
  .object({
    id: z.string().uuid(),
    academyId: z.string().uuid(),
    groupId: z.string().uuid().optional(),
    dayOfWeek: z.number().int().min(1).max(7).optional(),
    startTime: z.string().regex(timePattern).optional(),
    endTime: z.string().regex(timePattern).optional(),
    location: z.string().trim().min(1).max(160).optional(),
    effectiveFrom: z.string().refine(isIsoDate).optional(),
    effectiveUntil: z.string().refine(isIsoDate).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (value) =>
      !value.startTime ||
      !value.endTime ||
      value.startTime < value.endTime,
    {
      message: "La hora final debe ser posterior a la hora inicial.",
      path: ["endTime"],
    },
  )
  .refine(
    (value) =>
      !value.effectiveFrom ||
      !value.effectiveUntil ||
      value.effectiveUntil >= value.effectiveFrom,
    {
      message: "La vigencia final no puede ser anterior a la inicial.",
      path: ["effectiveUntil"],
    },
  );

const deleteScheduleSchema = z.object({
  id: z.string().uuid(),
  academyId: z.string().uuid(),
});

function defaultRange() {
  const from = new Date();
  const to = addUtcDays(from, 42);
  return { from: toIsoDate(from), to: toIsoDate(to) };
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const academyId = params.get("academyId");
  const defaults = defaultRange();
  const from = params.get("from") ?? defaults.from;
  const to = params.get("to") ?? defaults.to;

  if (!academyId || !z.string().uuid().safeParse(academyId).success || !isIsoDate(from) || !isIsoDate(to)) {
    return Response.json(
      { error: "academyId, from y to deben tener valores válidos." },
      { status: 400 },
    );
  }

  if (from > to) {
    return Response.json({ error: "El rango de fechas no es válido." }, { status: 400 });
  }

  const access = await requireAcademyAccess(academyId, [
    "academy_owner",
    "academy_admin",
    "finance",
    "viewer",
  ]);
  if (!access.ok) {
    return Response.json({ error: access.error }, { status: access.status });
  }

  try {
    return Response.json({ ok: true, ...(await listSchedules({ academyId, from, to })) });
  } catch (error) {
    console.error("Schedule listing failed", error);
    return Response.json({ error: "No se pudieron cargar los horarios." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createScheduleSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: "El horario no tiene el formato esperado.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const access = await requireAcademyAccess(parsed.data.academyId, [
    "academy_owner",
    "academy_admin",
  ]);
  if (!access.ok) {
    return Response.json({ error: access.error }, { status: access.status });
  }

  try {
    const db = getDb();
    const [group] = await db
      .select({ id: trainingGroups.id })
      .from(trainingGroups)
      .where(
        and(
          eq(trainingGroups.id, parsed.data.groupId),
          eq(trainingGroups.academyId, parsed.data.academyId),
        ),
      )
      .limit(1);

    if (!group) {
      return Response.json({ error: "El grupo no pertenece a la academia." }, { status: 404 });
    }

    const [schedule] = await db
      .insert(trainingGroupSchedules)
      .values(parsed.data)
      .returning();

    await writeAuditLog({
      scope: "academy",
      academyId: parsed.data.academyId,
      actorUserId: access.actor.userId,
      action: "schedule.created",
      entityType: "training_group_schedule",
      entityId: schedule?.id,
      metadata: { groupId: parsed.data.groupId },
    });

    return Response.json({ ok: true, schedule }, { status: 201 });
  } catch (error) {
    console.error("Schedule creation failed", error);
    return Response.json(
      { error: "No se pudo guardar el horario. Revisa si ya existe uno igual." },
      { status: 409 },
    );
  }
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = updateScheduleSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: "La actualización del horario no es válida.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const access = await requireAcademyAccess(parsed.data.academyId, [
    "academy_owner",
    "academy_admin",
  ]);
  if (!access.ok) {
    return Response.json({ error: access.error }, { status: access.status });
  }

  try {
    const db = getDb();
    const { id, academyId, ...changes } = parsed.data;

    if (changes.groupId) {
      const [group] = await db
        .select({ id: trainingGroups.id })
        .from(trainingGroups)
        .where(and(eq(trainingGroups.id, changes.groupId), eq(trainingGroups.academyId, academyId)))
        .limit(1);

      if (!group) {
        return Response.json({ error: "El grupo no pertenece a la academia." }, { status: 404 });
      }
    }

    const [schedule] = await db
      .update(trainingGroupSchedules)
      .set({ ...changes, updatedAt: new Date() })
      .where(
        and(eq(trainingGroupSchedules.id, id), eq(trainingGroupSchedules.academyId, academyId)),
      )
      .returning();

    if (!schedule) {
      return Response.json({ error: "Horario no encontrado." }, { status: 404 });
    }

    await writeAuditLog({
      scope: "academy",
      academyId,
      actorUserId: access.actor.userId,
      action: "schedule.updated",
      entityType: "training_group_schedule",
      entityId: schedule.id,
      metadata: { changes },
    });

    return Response.json({ ok: true, schedule });
  } catch (error) {
    console.error("Schedule update failed", error);
    return Response.json({ error: "No se pudo actualizar el horario." }, { status: 409 });
  }
}

export async function DELETE(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = deleteScheduleSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json({ error: "Se necesita id y academyId válidos." }, { status: 400 });
  }

  const access = await requireAcademyAccess(parsed.data.academyId, [
    "academy_owner",
    "academy_admin",
  ]);
  if (!access.ok) {
    return Response.json({ error: access.error }, { status: access.status });
  }

  try {
    const db = getDb();
    const [schedule] = await db
      .update(trainingGroupSchedules)
      .set({ isActive: false, updatedAt: new Date() })
      .where(
        and(
          eq(trainingGroupSchedules.id, parsed.data.id),
          eq(trainingGroupSchedules.academyId, parsed.data.academyId),
        ),
      )
      .returning({ id: trainingGroupSchedules.id });

    if (!schedule) {
      return Response.json({ error: "Horario no encontrado." }, { status: 404 });
    }

    await writeAuditLog({
      scope: "academy",
      academyId: parsed.data.academyId,
      actorUserId: access.actor.userId,
      action: "schedule.deactivated",
      entityType: "training_group_schedule",
      entityId: schedule.id,
    });

    return Response.json({ ok: true, id: schedule.id });
  } catch (error) {
    console.error("Schedule deletion failed", error);
    return Response.json({ error: "No se pudo desactivar el horario." }, { status: 503 });
  }
}
