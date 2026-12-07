import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { sessionStatusEnum, trainingSessions } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { isIsoDate } from "@/lib/schedules";
import { requireAcademyAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const sessionStatuses = z.enum(sessionStatusEnum.enumValues);

const updateSessionSchema = z
  .object({
    id: z.string().uuid(),
    academyId: z.string().uuid(),
    sessionDate: z.string().refine(isIsoDate).optional(),
    startTime: z.string().regex(timePattern).optional(),
    endTime: z.string().regex(timePattern).optional(),
    location: z.string().trim().min(1).max(160).optional(),
    status: sessionStatuses.optional(),
  })
  .refine(
    (value) => !value.startTime || !value.endTime || value.startTime < value.endTime,
    {
      message: "La hora final debe ser posterior a la hora inicial.",
      path: ["endTime"],
    },
  );

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = updateSessionSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: "La actualización de la sesión no es válida.", details: parsed.error.flatten() },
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
    const [session] = await db
      .update(trainingSessions)
      .set(changes)
      .where(and(eq(trainingSessions.id, id), eq(trainingSessions.academyId, academyId)))
      .returning();

    if (!session) {
      return Response.json({ error: "Sesión no encontrada." }, { status: 404 });
    }

    await writeAuditLog({
      scope: "academy",
      academyId: parsed.data.academyId,
      actorUserId: access.actor.userId,
      action: "session.updated",
      entityType: "training_session",
      entityId: session.id,
      metadata: { changes },
    });

    return Response.json({ ok: true, session });
  } catch (error) {
    console.error("Training session update failed", error);
    return Response.json({ error: "No se pudo actualizar la sesión." }, { status: 409 });
  }
}
