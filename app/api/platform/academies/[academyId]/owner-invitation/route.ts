import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { withTransaction } from "@/db/transaction";
import { academyInvitations, academyMemberships, academies, users } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { isAcademyAccessBlocked } from "@/lib/auth/academy-status";
import { requirePlatformAccess } from "@/lib/auth/session";
import {
  buildOwnerLoginUrl,
  isOwnerInvitationUsable,
  OWNER_INVITATION_TTL_MS,
  ownerInvitationInputSchema,
} from "@/lib/platform/owner-invitation";
import { getAppUrl } from "@/lib/config/env";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ academyId: string }> };

function validAcademyId(academyId: string) {
  return z.string().uuid().safeParse(academyId).success;
}

export async function GET(_request: Request, { params }: RouteContext) {
  const access = await requirePlatformAccess(["platform_owner", "platform_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const { academyId } = await params;
  if (!validAcademyId(academyId)) {
    return Response.json({ error: "El identificador de la academia no es válido." }, { status: 400 });
  }

  try {
    const db = getDb();
    const [academy] = await db
      .select({ status: academies.status, contactEmail: academies.contactEmail })
      .from(academies)
      .where(eq(academies.id, academyId))
      .limit(1);
    if (!academy) return Response.json({ error: "Academia no encontrada." }, { status: 404 });

    const [[activeOwner], [latestInvitation]] = await Promise.all([
      db
        .select({ id: academyMemberships.id })
        .from(academyMemberships)
        .innerJoin(users, eq(users.id, academyMemberships.userId))
        .where(and(
          eq(academyMemberships.academyId, academyId),
          eq(academyMemberships.role, "academy_owner"),
          eq(academyMemberships.status, "active"),
          eq(users.status, "active"),
        ))
        .limit(1),
      db
        .select({
          id: academyInvitations.id,
          email: academyInvitations.email,
          status: academyInvitations.status,
          expiresAt: academyInvitations.expiresAt,
        })
        .from(academyInvitations)
        .where(and(
          eq(academyInvitations.academyId, academyId),
          eq(academyInvitations.role, "academy_owner"),
        ))
        .orderBy(desc(academyInvitations.createdAt))
        .limit(1),
    ]);

    const invitationIsUsable = latestInvitation
      ? isOwnerInvitationUsable(latestInvitation)
      : false;

    return Response.json({
      ok: true,
      academyStatus: academy.status,
      ownerMembershipActive: Boolean(activeOwner),
      defaultEmail: latestInvitation?.email ?? academy.contactEmail,
      latestInvitation: latestInvitation
        ? {
            ...latestInvitation,
            expiresAt: latestInvitation.expiresAt.toISOString(),
            isUsable: invitationIsUsable,
            loginUrl: invitationIsUsable
              ? buildOwnerLoginUrl(getAppUrl(), latestInvitation.id)
              : null,
          }
        : null,
    });
  } catch (error) {
    console.error("Platform owner invitation lookup failed", error);
    return Response.json({ error: "No se pudo cargar la invitación del dueño." }, { status: 503 });
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  const access = await requirePlatformAccess(["platform_owner", "platform_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const { academyId } = await params;
  if (!validAcademyId(academyId)) {
    return Response.json({ error: "El identificador de la academia no es válido." }, { status: 400 });
  }

  const parsed = ownerInvitationInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: "Ingresa un correo válido para el dueño.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const email = parsed.data.email;
  const now = new Date();
  try {
    const result = await withTransaction(async (tx) => {
      const [academy] = await tx
        .select({ status: academies.status })
        .from(academies)
        .where(eq(academies.id, academyId))
        .limit(1);
      if (!academy) return { kind: "not-found" as const };
      if (isAcademyAccessBlocked(academy.status)) return { kind: "blocked" as const };

      const [activeOwner] = await tx
        .select({ id: academyMemberships.id })
        .from(academyMemberships)
        .innerJoin(users, eq(users.id, academyMemberships.userId))
        .where(and(
          eq(academyMemberships.academyId, academyId),
          eq(academyMemberships.role, "academy_owner"),
          eq(academyMemberships.status, "active"),
          eq(users.status, "active"),
        ))
        .limit(1);
      if (activeOwner) return { kind: "owner-active" as const };

      const [previousInvitation] = await tx
        .select({ id: academyInvitations.id, email: academyInvitations.email })
        .from(academyInvitations)
        .where(and(
          eq(academyInvitations.academyId, academyId),
          eq(academyInvitations.role, "academy_owner"),
        ))
        .orderBy(desc(academyInvitations.createdAt))
        .limit(1);

      await tx
        .update(academyInvitations)
        .set({ status: "expired" })
        .where(and(
          eq(academyInvitations.academyId, academyId),
          eq(academyInvitations.role, "academy_owner"),
          eq(academyInvitations.status, "pending"),
          lte(academyInvitations.expiresAt, now),
        ));
      await tx
        .update(academyInvitations)
        .set({ status: "revoked" })
        .where(and(
          eq(academyInvitations.academyId, academyId),
          eq(academyInvitations.role, "academy_owner"),
          eq(academyInvitations.status, "pending"),
          gt(academyInvitations.expiresAt, now),
        ));

      const expiresAt = new Date(now.getTime() + OWNER_INVITATION_TTL_MS);
      const [invitation] = await tx
        .insert(academyInvitations)
        .values({
          academyId,
          email,
          role: "academy_owner",
          tokenHash: randomBytes(32).toString("hex"),
          invitedByUserId: access.actor.userId,
          expiresAt,
        })
        .returning({
          id: academyInvitations.id,
          email: academyInvitations.email,
          status: academyInvitations.status,
          expiresAt: academyInvitations.expiresAt,
        });

      if (!invitation) throw new Error("Owner invitation insert returned no row.");

      return {
        kind: "created" as const,
        academyStatus: academy.status,
        invitation,
        previousInvitation,
      };
    });

    if (result.kind === "not-found") {
      return Response.json({ error: "Academia no encontrada." }, { status: 404 });
    }
    if (result.kind === "blocked") {
      return Response.json(
        { error: "Reactiva la academia antes de generar una invitación para su dueño." },
        { status: 409 },
      );
    }
    if (result.kind === "owner-active") {
      return Response.json({ error: "La academia ya tiene un dueño con acceso activo." }, { status: 409 });
    }

    await writeAuditLog({
      scope: "platform",
      academyId,
      actorUserId: access.actor.userId,
      action: result.previousInvitation ? "academy.owner_invitation.renewed" : "academy.owner_invitation.created",
      entityType: "academy_invitation",
      entityId: result.invitation.id,
      metadata: {
        previousInvitationId: result.previousInvitation?.id ?? null,
        emailChanged: Boolean(
          result.previousInvitation?.email &&
          result.previousInvitation.email.toLowerCase() !== email,
        ),
        expiresAt: result.invitation.expiresAt.toISOString(),
      },
    });

    const loginUrl = buildOwnerLoginUrl(getAppUrl(), result.invitation.id);
    return Response.json({
      ok: true,
      academyStatus: result.academyStatus,
      ownerMembershipActive: false,
      defaultEmail: result.invitation.email,
      latestInvitation: {
        ...result.invitation,
        expiresAt: result.invitation.expiresAt.toISOString(),
        isUsable: true,
        loginUrl,
      },
    }, { status: 201 });
  } catch (error) {
    console.error("Platform owner invitation generation failed", error);
    return Response.json({ error: "No se pudo generar la nueva invitación." }, { status: 409 });
  }
}
