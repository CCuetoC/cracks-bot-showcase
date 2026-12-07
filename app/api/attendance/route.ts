import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { attendance, trainingSessions } from "@/db/schema";
import { getSessionRoster } from "@/lib/academy/queries";
import { writeAuditLog } from "@/lib/audit";
import { requireAcademyAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

const statusSchema = z.enum(["present", "absent", "late", "excused", "pending"]);
const attendancePayloadSchema = z.object({
  academyId: z.string().uuid(),
  sessionId: z.string().uuid(),
  entries: z
    .array(
      z.object({
        athleteId: z.string().uuid(),
        status: statusSchema,
        note: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .min(1),
});

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const academyId = params.get("academyId");
  const sessionId = params.get("sessionId");
  if (!academyId || !sessionId || !z.string().uuid().safeParse(academyId).success || !z.string().uuid().safeParse(sessionId).success) {
    return Response.json({ error: "academyId y sessionId deben ser UUID válidos." }, { status: 400 });
  }
  const access = await requireAcademyAccess(academyId, ["academy_owner", "academy_admin", "viewer"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const [session] = await getDb().select().from(trainingSessions).where(and(eq(trainingSessions.id, sessionId), eq(trainingSessions.academyId, academyId))).limit(1);
  if (!session) return Response.json({ error: "Sesión no encontrada." }, { status: 404 });
  return Response.json({ ok: true, session, roster: await getSessionRoster(academyId, sessionId) });
}

export async function POST(request: Request) {
  const parsed = attendancePayloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "El pase de lista requiere academia, sesión y atletas válidos.", details: parsed.error.flatten() }, { status: 400 });
  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const db = getDb();
  try {
    const [session] = await db.select({ id: trainingSessions.id, status: trainingSessions.status }).from(trainingSessions).where(and(eq(trainingSessions.id, parsed.data.sessionId), eq(trainingSessions.academyId, parsed.data.academyId))).limit(1);
    if (!session) return Response.json({ error: "Sesión no encontrada." }, { status: 404 });
    if (session.status === "cancelled") return Response.json({ error: "No se puede pasar lista en una sesión cancelada." }, { status: 409 });

    const roster = await getSessionRoster(parsed.data.academyId, parsed.data.sessionId);
    const allowedAthletes = new Set((roster ?? []).map((athlete) => athlete.id));
    const unknownAthletes = parsed.data.entries.filter((entry) => !allowedAthletes.has(entry.athleteId));
    if (unknownAthletes.length) return Response.json({ error: "Uno o más atletas no pertenecen al grupo de la sesión." }, { status: 422 });

    const values = parsed.data.entries.map((entry) => ({
      academyId: parsed.data.academyId,
      sessionId: parsed.data.sessionId,
      athleteId: entry.athleteId,
      status: entry.status,
      note: entry.note ?? null,
      markedByUserId: access.actor.userId,
      markedAt: new Date(),
    }));
    await db.insert(attendance).values(values).onConflictDoUpdate({
      target: [attendance.academyId, attendance.sessionId, attendance.athleteId],
      set: { status: sql`excluded.status`, note: sql`excluded.note`, markedByUserId: sql`excluded.marked_by_user_id`, markedAt: sql`excluded.marked_at` },
    });
    await writeAuditLog({ scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId, action: "attendance.batch_saved", entityType: "training_session", entityId: parsed.data.sessionId, metadata: { count: values.length } });
    return Response.json({ ok: true, persisted: true, mode: "database", count: values.length });
  } catch (error) {
    console.error("Attendance persistence failed", error);
    return Response.json({ error: "No se pudo guardar la asistencia en este momento." }, { status: 503 });
  }
}
