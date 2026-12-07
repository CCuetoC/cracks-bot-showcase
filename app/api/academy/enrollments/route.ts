import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withTransaction } from "@/db/transaction";
import { athletes, enrollments } from "@/db/schema";
import { writeAuditLogInTransaction } from "@/lib/audit";
import { requireAcademyManagerAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

const mutationSchema = z.object({
  academyId: z.string().uuid(),
  enrollmentId: z.string().uuid(),
  action: z.enum(["pause", "reactivate"]),
});

export async function POST(request: Request) {
  const parsed = mutationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "La acción sobre la matrícula no tiene el formato esperado.", details: parsed.error.flatten() }, { status: 400 });
  const access = await requireAcademyManagerAccess(parsed.data.academyId);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    const enrollment = await withTransaction(async (tx) => {
      const [current] = await tx
        .select({ id: enrollments.id, athleteId: enrollments.athleteId, groupId: enrollments.groupId, status: enrollments.status, athleteActive: athletes.isActive })
        .from(enrollments)
        .innerJoin(athletes, and(eq(athletes.id, enrollments.athleteId), eq(athletes.academyId, parsed.data.academyId)))
        .where(and(eq(enrollments.id, parsed.data.enrollmentId), eq(enrollments.academyId, parsed.data.academyId)))
        .for("update")
        .limit(1);
      if (!current) throw new Error("ENROLLMENT_NOT_FOUND");
      const expected = parsed.data.action === "pause" ? "active" : "paused";
      const next = parsed.data.action === "pause" ? "paused" : "active";
      if (current.status !== expected || (next === "active" && !current.athleteActive)) throw new Error("ENROLLMENT_STATE_CONFLICT");
      const now = new Date();
      const [updated] = await tx
        .update(enrollments)
        .set({ status: next, pausedAt: next === "paused" ? now : null })
        .where(and(eq(enrollments.id, current.id), eq(enrollments.academyId, parsed.data.academyId)))
        .returning();
      if (!updated) throw new Error("ENROLLMENT_NOT_FOUND");
      await writeAuditLogInTransaction(tx, {
        scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId,
        action: next === "paused" ? "enrollment.paused" : "enrollment.reactivated",
        entityType: "enrollment", entityId: updated.id,
        metadata: { athleteId: updated.athleteId, groupId: updated.groupId, previousStatus: current.status, status: next },
      });
      return updated;
    });
    return Response.json({ ok: true, enrollment });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "ENROLLMENT_NOT_FOUND") return Response.json({ error: "No se encontró esa matrícula en la academia." }, { status: 404 });
      if (error.message === "ENROLLMENT_STATE_CONFLICT") return Response.json({ error: "La matrícula ya cambió de estado o el atleta está dado de baja." }, { status: 409 });
    }
    console.error("Academy enrollment update failed", { action: parsed.data.action, academyId: parsed.data.academyId });
    return Response.json({ error: "No se pudo actualizar la matrícula." }, { status: 409 });
  }
}
