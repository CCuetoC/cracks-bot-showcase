import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withTransaction } from "@/db/transaction";
import { academySettings, athletes, billingCharges, enrollments, trainingGroups } from "@/db/schema";
import { requireAcademyManagerAccess } from "@/lib/auth/session";
import { writeAuditLogInTransaction } from "@/lib/audit";

export const runtime = "nodejs";

const athleteSchema = z.object({
  academyId: z.string().uuid(),
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(120),
  birthDate: z.string().date().nullable().optional(),
  documentNumber: z.string().trim().max(24).nullable().optional(),
  jerseyNumber: z.coerce.number().int().min(0).max(999).nullable().optional(),
  groupId: z.string().uuid(),
  monthlyFee: z.coerce.number().positive().max(100000).optional(),
  enrolledAt: z.string().date().optional(),
});

const athleteLifecycleSchema = z.discriminatedUnion("action", [
  z.object({ academyId: z.string().uuid(), athleteId: z.string().uuid(), action: z.literal("end") }),
  z.object({
    academyId: z.string().uuid(),
    athleteId: z.string().uuid(),
    action: z.literal("reenroll"),
    groupId: z.string().uuid(),
    monthlyFee: z.coerce.number().positive().max(100000).optional(),
    enrolledAt: z.string().date().optional(),
  }),
]);

export async function POST(request: Request) {
  const parsed = athleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Completa los datos del atleta y su grupo.", details: parsed.error.flatten() }, { status: 400 });
  const access = await requireAcademyManagerAccess(parsed.data.academyId);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    const result = await withTransaction(async (tx) => {
      const [group] = await tx.select({ id: trainingGroups.id, monthlyFee: trainingGroups.monthlyFee }).from(trainingGroups).where(and(eq(trainingGroups.id, parsed.data.groupId), eq(trainingGroups.academyId, parsed.data.academyId), eq(trainingGroups.isActive, true))).limit(1);
      if (!group) throw new Error("GROUP_NOT_FOUND");
      const [settings] = await tx.select({ defaultMonthlyFee: academySettings.defaultMonthlyFee, billingDay: academySettings.billingDay }).from(academySettings).where(eq(academySettings.academyId, parsed.data.academyId)).limit(1);
      const monthlyFee = parsed.data.monthlyFee ?? Number(group.monthlyFee ?? settings?.defaultMonthlyFee ?? 0);
      const [athlete] = await tx.insert(athletes).values({
        academyId: parsed.data.academyId,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        birthDate: parsed.data.birthDate ?? null,
        documentNumber: parsed.data.documentNumber?.trim() || null,
        jerseyNumber: parsed.data.jerseyNumber ?? null,
        createdByUserId: access.actor.userId,
      }).returning();
      if (!athlete) throw new Error("ATHLETE_CREATE_FAILED");
      const [enrollment] = await tx.insert(enrollments).values({ academyId: parsed.data.academyId, athleteId: athlete.id, groupId: parsed.data.groupId, monthlyFee: monthlyFee.toFixed(2), enrolledAt: parsed.data.enrolledAt ?? new Date().toISOString().slice(0, 10) }).returning();
      if (!enrollment) throw new Error("ENROLLMENT_CREATE_FAILED");
      const billingPeriod = new Date().toISOString().slice(0, 7);
      const dueDate = `${billingPeriod}-${String(Math.min(settings?.billingDay ?? 5, new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 0)).getUTCDate())).padStart(2, "0")}`;
      await tx.insert(billingCharges).values({ academyId: parsed.data.academyId, athleteId: athlete.id, enrollmentId: enrollment.id, billingPeriod, dueDate, amount: monthlyFee.toFixed(2), createdByUserId: access.actor.userId }).onConflictDoNothing({ target: [billingCharges.academyId, billingCharges.athleteId, billingCharges.billingPeriod] });
      await writeAuditLogInTransaction(tx, { scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId, action: "athlete.enrolled", entityType: "athlete", entityId: athlete.id, metadata: { enrollmentId: enrollment.id, groupId: enrollment.groupId } });
      return { athlete, enrollment };
    });

    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "GROUP_NOT_FOUND") return Response.json({ error: "El grupo no existe o está inactivo en esta academia." }, { status: 404 });
    console.error("Athlete enrollment creation failed", error);
    return Response.json({ error: "No se pudo registrar el atleta. Revisa si el documento ya existe." }, { status: 409 });
  }
}

export async function PATCH(request: Request) {
  const parsed = athleteLifecycleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "La acción sobre el atleta no tiene el formato esperado.", details: parsed.error.flatten() }, { status: 400 });
  }
  const access = await requireAcademyManagerAccess(parsed.data.academyId);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const lifecycleInput = parsed.data;

  try {
    if (lifecycleInput.action === "end") {
      const result = await withTransaction(async (tx) => {
        const [athlete] = await tx
          .select({ id: athletes.id, isActive: athletes.isActive })
          .from(athletes)
          .where(and(eq(athletes.id, lifecycleInput.athleteId), eq(athletes.academyId, lifecycleInput.academyId)))
          .for("update")
          .limit(1);
        if (!athlete) throw new Error("ATHLETE_NOT_FOUND");
        if (!athlete.isActive) throw new Error("ATHLETE_ALREADY_ENDED");

        const now = new Date();
        const endedAt = now.toISOString().slice(0, 10);
        const endedEnrollments = await tx
          .update(enrollments)
          .set({ status: "ended", endedAt })
          .where(and(
            eq(enrollments.academyId, lifecycleInput.academyId),
            eq(enrollments.athleteId, athlete.id),
            inArray(enrollments.status, ["active", "paused"]),
          ))
          .returning({ id: enrollments.id });
        await tx
          .update(athletes)
          .set({ isActive: false, updatedAt: now })
          .where(and(eq(athletes.id, athlete.id), eq(athletes.academyId, lifecycleInput.academyId)));

        await writeAuditLogInTransaction(tx, {
          scope: "academy",
          academyId: lifecycleInput.academyId,
          actorUserId: access.actor.userId,
          action: "athlete.ended",
          entityType: "athlete",
          entityId: athlete.id,
          metadata: { endedEnrollmentCount: endedEnrollments.length },
        });
        return { endedEnrollmentCount: endedEnrollments.length };
      });
      return Response.json({ ok: true, ...result });
    }

    if (lifecycleInput.action !== "reenroll") {
      return Response.json({ error: "La acción sobre el atleta no tiene el formato esperado." }, { status: 400 });
    }

    const result = await withTransaction(async (tx) => {
      const [athlete] = await tx
        .select({ id: athletes.id, isActive: athletes.isActive })
        .from(athletes)
        .where(and(eq(athletes.id, lifecycleInput.athleteId), eq(athletes.academyId, lifecycleInput.academyId)))
        .for("update")
        .limit(1);
      if (!athlete) throw new Error("ATHLETE_NOT_FOUND");
      if (athlete.isActive) throw new Error("ATHLETE_NOT_ENDED");

      const [group] = await tx
        .select({ id: trainingGroups.id, monthlyFee: trainingGroups.monthlyFee })
        .from(trainingGroups)
        .where(and(
          eq(trainingGroups.id, lifecycleInput.groupId),
          eq(trainingGroups.academyId, lifecycleInput.academyId),
          eq(trainingGroups.isActive, true),
        ))
        .limit(1);
      if (!group) throw new Error("GROUP_NOT_FOUND");

      const [settings] = await tx
        .select({ defaultMonthlyFee: academySettings.defaultMonthlyFee, billingDay: academySettings.billingDay })
        .from(academySettings)
        .where(eq(academySettings.academyId, lifecycleInput.academyId))
        .limit(1);
      const monthlyFee = lifecycleInput.monthlyFee ?? Number(group.monthlyFee ?? settings?.defaultMonthlyFee ?? 0);
      const now = new Date();
      const [enrollment] = await tx
        .insert(enrollments)
        .values({
          academyId: lifecycleInput.academyId,
          athleteId: athlete.id,
          groupId: group.id,
          monthlyFee: monthlyFee.toFixed(2),
          enrolledAt: lifecycleInput.enrolledAt ?? now.toISOString().slice(0, 10),
          status: "active",
        })
        .returning();
      if (!enrollment) throw new Error("REENROLLMENT_CREATE_FAILED");

      await tx
        .update(athletes)
        .set({ isActive: true, updatedAt: now })
        .where(and(eq(athletes.id, athlete.id), eq(athletes.academyId, lifecycleInput.academyId)));

      const billingPeriod = now.toISOString().slice(0, 7);
      const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
      const dueDate = `${billingPeriod}-${String(Math.min(settings?.billingDay ?? 5, lastDay)).padStart(2, "0")}`;
      await tx
        .insert(billingCharges)
        .values({
          academyId: lifecycleInput.academyId,
          athleteId: athlete.id,
          enrollmentId: enrollment.id,
          billingPeriod,
          dueDate,
          amount: monthlyFee.toFixed(2),
          createdByUserId: access.actor.userId,
        })
        .onConflictDoNothing({ target: [billingCharges.academyId, billingCharges.athleteId, billingCharges.billingPeriod] });

      await writeAuditLogInTransaction(tx, {
        scope: "academy",
        academyId: parsed.data.academyId,
        actorUserId: access.actor.userId,
        action: "athlete.reenrolled",
        entityType: "athlete",
        entityId: athlete.id,
        metadata: { enrollmentId: enrollment.id, groupId: enrollment.groupId },
      });
      return { enrollment };
    });
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "ATHLETE_NOT_FOUND") return Response.json({ error: "Atleta no encontrado en esta academia." }, { status: 404 });
      if (error.message === "GROUP_NOT_FOUND") return Response.json({ error: "El grupo no existe o está inactivo en esta academia." }, { status: 404 });
      if (error.message === "ATHLETE_ALREADY_ENDED") return Response.json({ error: "El atleta ya está dado de baja." }, { status: 409 });
      if (error.message === "ATHLETE_NOT_ENDED") return Response.json({ error: "Solo se puede crear un nuevo ciclo para un atleta dado de baja." }, { status: 409 });
    }
    console.error("Athlete lifecycle update failed", { action: parsed.data.action, academyId: parsed.data.academyId });
    return Response.json({ error: "No se pudo actualizar el estado del atleta." }, { status: 409 });
  }
}
