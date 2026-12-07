import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withTransaction } from "@/db/transaction";
import { academyMemberships, guardianAthletes, guardianProfiles, telegramBindings } from "@/db/schema";
import { writeAuditLogInTransaction } from "@/lib/audit";
import { getAcademyFamilies } from "@/lib/academy/queries";
import { requireAcademyAccess, requireAcademyManagerAccess } from "@/lib/auth/session";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const runtime = "nodejs";

const familyMutationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("suspend_guardian"), academyId: z.string().uuid(), guardianProfileId: z.string().uuid() }),
  z.object({ action: z.literal("reactivate_guardian"), academyId: z.string().uuid(), guardianProfileId: z.string().uuid() }),
  z.object({ action: z.literal("unlink"), academyId: z.string().uuid(), guardianProfileId: z.string().uuid(), athleteId: z.string().uuid() }),
]);

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("academyId");
  const context = requested ? null : await resolveAcademyContext();
  const academyId = requested ?? context?.academy.id;
  if (!academyId || !z.string().uuid().safeParse(academyId).success) {
    return Response.json({ error: "academyId debe ser un UUID válido." }, { status: 400 });
  }

  const access = await requireAcademyAccess(academyId, [
    "academy_owner",
    "academy_admin",
    "finance",
    "viewer",
  ]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    return Response.json({ ok: true, families: await getAcademyFamilies(academyId) });
  } catch (error) {
    console.error("Academy family listing failed", error);
    return Response.json({ error: "No se pudieron cargar las familias." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const parsed = familyMutationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "La acción familiar no tiene el formato esperado.", details: parsed.error.flatten() }, { status: 400 });
  const access = await requireAcademyManagerAccess(parsed.data.academyId);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    const result = await withTransaction(async (tx) => {
      const [guardian] = await tx
        .select({ id: guardianProfiles.id, membershipId: guardianProfiles.membershipId, userId: guardianProfiles.userId, membershipStatus: academyMemberships.status, role: academyMemberships.role })
        .from(guardianProfiles)
        .innerJoin(academyMemberships, and(eq(academyMemberships.id, guardianProfiles.membershipId), eq(academyMemberships.academyId, parsed.data.academyId)))
        .where(and(eq(guardianProfiles.id, parsed.data.guardianProfileId), eq(guardianProfiles.academyId, parsed.data.academyId)))
        .for("update")
        .limit(1);
      if (!guardian || guardian.role !== "guardian") throw new Error("GUARDIAN_NOT_FOUND");

      if (parsed.data.action === "suspend_guardian" || parsed.data.action === "reactivate_guardian") {
        const nextStatus = parsed.data.action === "suspend_guardian" ? "suspended" : "active";
        const expectedStatus = parsed.data.action === "suspend_guardian" ? "active" : "suspended";
        if (guardian.membershipStatus !== expectedStatus) throw new Error("GUARDIAN_STATE_CONFLICT");
        const [activeLink] = await tx.select({ id: guardianAthletes.id }).from(guardianAthletes).where(and(
          eq(guardianAthletes.academyId, parsed.data.academyId),
          eq(guardianAthletes.guardianProfileId, guardian.id),
          eq(guardianAthletes.isActive, true),
        )).limit(1);
        if (!activeLink) throw new Error("GUARDIAN_WITHOUT_LINKS");
        await tx.update(academyMemberships).set({ status: nextStatus, updatedAt: new Date() }).where(and(
          eq(academyMemberships.id, guardian.membershipId),
          eq(academyMemberships.academyId, parsed.data.academyId),
        ));
        await writeAuditLogInTransaction(tx, {
          scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId,
          action: nextStatus === "suspended" ? "guardian.access_suspended" : "guardian.access_reactivated",
          entityType: "academy_membership", entityId: guardian.membershipId,
          metadata: { previousStatus: guardian.membershipStatus, status: nextStatus },
        });
        return { status: nextStatus };
      }

      const [link] = await tx.select({ id: guardianAthletes.id, isActive: guardianAthletes.isActive }).from(guardianAthletes).where(and(
        eq(guardianAthletes.academyId, parsed.data.academyId),
        eq(guardianAthletes.guardianProfileId, guardian.id),
        eq(guardianAthletes.athleteId, parsed.data.athleteId),
      )).for("update").limit(1);
      if (!link || !link.isActive) throw new Error("GUARDIAN_LINK_NOT_FOUND");

      const unlinkedAt = new Date();
      await tx.update(guardianAthletes).set({ isActive: false, unlinkedAt }).where(eq(guardianAthletes.id, link.id));
      const [{ activeLinks }] = await tx.select({ activeLinks: sql<number>`count(*)` }).from(guardianAthletes).where(and(
        eq(guardianAthletes.academyId, parsed.data.academyId),
        eq(guardianAthletes.guardianProfileId, guardian.id),
        eq(guardianAthletes.isActive, true),
      ));
      const lastLink = Number(activeLinks) === 0;
      if (lastLink) {
        await tx.update(academyMemberships).set({ status: "revoked", updatedAt: unlinkedAt }).where(and(
          eq(academyMemberships.id, guardian.membershipId),
          eq(academyMemberships.academyId, parsed.data.academyId),
        ));
        await tx.update(telegramBindings).set({ isActive: false }).where(and(
          eq(telegramBindings.academyId, parsed.data.academyId),
          eq(telegramBindings.userId, guardian.userId),
        ));
      }
      await writeAuditLogInTransaction(tx, {
        scope: "academy", academyId: parsed.data.academyId, actorUserId: access.actor.userId,
        action: "guardian.athlete_unlinked", entityType: "guardian_athlete", entityId: link.id,
        metadata: { athleteId: parsed.data.athleteId, remainingLinks: Number(activeLinks), membershipRevoked: lastLink },
      });
      return { remainingLinks: Number(activeLinks), membershipRevoked: lastLink };
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "GUARDIAN_NOT_FOUND" || error.message === "GUARDIAN_LINK_NOT_FOUND") return Response.json({ error: "No se encontró un vínculo activo de esta familia en la academia." }, { status: 404 });
      if (error.message === "GUARDIAN_STATE_CONFLICT") return Response.json({ error: "El acceso de la familia ya tiene ese estado." }, { status: 409 });
      if (error.message === "GUARDIAN_WITHOUT_LINKS") return Response.json({ error: "No se puede cambiar el acceso de una familia sin hijos vinculados." }, { status: 409 });
    }
    console.error("Academy family update failed", { action: parsed.data.action, academyId: parsed.data.academyId });
    return Response.json({ error: "No se pudo actualizar el acceso familiar." }, { status: 409 });
  }
}
