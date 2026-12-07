import { and, eq, gt, ilike } from "drizzle-orm";
import { getDb } from "@/db";
import {
  academyInvitations,
  academyMemberships,
  academies,
  academyRoleEnum,
  platformMembers,
  platformRoleEnum,
  users,
} from "@/db/schema";
import { auth } from "@/lib/auth/neon";
import { isAcademyAccessBlocked } from "@/lib/auth/academy-status";
import { getPlatformOwnerEmail, isConfigured } from "@/lib/config/env";

export const ACADEMY_STAFF_ROLES = [
  "academy_owner",
  "academy_admin",
  "finance",
  "viewer",
] as const;

export type AcademyRole = (typeof academyRoleEnum.enumValues)[number];
export type PlatformRole = (typeof platformRoleEnum.enumValues)[number];
export type AcademyStaffRole = (typeof ACADEMY_STAFF_ROLES)[number];

export type SessionActor = {
  userId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  platformRole: PlatformRole | null;
  memberships: Array<{
    academyId: string;
    academyName: string;
    role: AcademyRole;
  }>;
};

type NeonAuthUser = {
  id: string;
  name?: string | null;
  email?: string | null;
  emailVerified?: boolean;
};

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function isWebRole(role: string): role is AcademyStaffRole {
  return ACADEMY_STAFF_ROLES.includes(role as AcademyStaffRole);
}

async function findPendingInvitation(email: string) {
  return getDb()
    .select()
    .from(academyInvitations)
    .where(
      and(
        ilike(academyInvitations.email, email),
        eq(academyInvitations.status, "pending"),
        gt(academyInvitations.expiresAt, new Date()),
      ),
    )
    .limit(1);
}

async function acceptStaffInvitation(
  invitation: typeof academyInvitations.$inferSelect,
  userId: string,
  now: Date,
) {
  if (!isWebRole(invitation.role)) {
    throw new Error("Los usuarios finales deben ingresar mediante Telegram.");
  }

  const db = getDb();
  await db
    .insert(academyMemberships)
    .values({
      academyId: invitation.academyId,
      userId,
      role: invitation.role,
      status: "active",
      invitedByUserId: invitation.invitedByUserId,
      invitedAt: invitation.createdAt,
      acceptedAt: now,
    })
    .onConflictDoUpdate({
      target: [academyMemberships.academyId, academyMemberships.userId],
      set: {
        role: invitation.role,
        status: "active",
        acceptedAt: now,
        updatedAt: now,
      },
    });

  await db
    .update(academyInvitations)
    .set({
      status: "accepted",
      acceptedByUserId: userId,
      acceptedAt: now,
    })
    .where(eq(academyInvitations.id, invitation.id));
}

/**
 * Links a Neon Auth identity to our domain user and applies business access.
 * Neon Auth proves who the person is; these tables decide what they can do.
 */
async function syncDomainUser(authUser: NeonAuthUser) {
  const email = authUser.email ? normalizeEmail(authUser.email) : "";
  if (!email) {
    return null;
  }

  const db = getDb();
  const now = new Date();
  const ownerEmail = normalizeEmail(getPlatformOwnerEmail());
  const [userByNeonId] = await db
    .select()
    .from(users)
    .where(eq(users.neonAuthUserId, authUser.id))
    .limit(1);
  const [userByEmail] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (userByNeonId && userByEmail && userByNeonId.id !== userByEmail.id) {
    console.error("Neon Auth identity/email collision", {
      neonAuthUserId: authUser.id,
      email,
    });
    return null;
  }

  let user = userByNeonId ?? userByEmail;

  if (!user) {
    if (isConfigured(ownerEmail) && ownerEmail === email) {
      const [createdUser] = await db
        .insert(users)
        .values({
          fullName: authUser.name?.trim() || email,
          email,
          neonAuthUserId: authUser.id,
          status: "active",
          lastLoginAt: now,
        })
        .returning();

      if (!createdUser) {
        return null;
      }

      user = createdUser;
      await db
        .insert(platformMembers)
        .values({ userId: user.id, role: "platform_owner", isActive: true })
        .onConflictDoUpdate({
          target: platformMembers.userId,
          set: { role: "platform_owner", isActive: true, updatedAt: now },
        });
    } else {
      const [invitation] = await findPendingInvitation(email);

      if (!invitation || !isWebRole(invitation.role)) {
        return null;
      }

      const [createdUser] = await db
        .insert(users)
        .values({
          fullName: authUser.name?.trim() || email,
          email,
          neonAuthUserId: authUser.id,
          status: "active",
          lastLoginAt: now,
        })
        .onConflictDoNothing({ target: users.email })
        .returning();

      if (createdUser) {
        user = createdUser;
        await acceptStaffInvitation(invitation, user.id, now);
      } else {
        // Two requests can synchronize the same first login at once (for
        // example, a middleware request and the page request). Re-read the
        // winner instead of turning the losing request into a false 403.
        const [concurrentUser] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!concurrentUser) {
          return null;
        }

        user = concurrentUser;
      }
    }
  }

  if (user.status !== "active") {
    return null;
  }

  if (user.neonAuthUserId && user.neonAuthUserId !== authUser.id) {
    console.error("Domain user is already linked to another Neon Auth identity", {
      userId: user.id,
      email,
    });
    return null;
  }

  if (isConfigured(ownerEmail) && ownerEmail === email) {
    await db
      .insert(platformMembers)
      .values({ userId: user.id, role: "platform_owner", isActive: true })
      .onConflictDoUpdate({
        target: platformMembers.userId,
        set: { role: "platform_owner", isActive: true, updatedAt: now },
      });
  }

  const [pendingInvitation] = await findPendingInvitation(email);
  if (pendingInvitation) {
    await acceptStaffInvitation(pendingInvitation, user.id, now);
  }

  const [updatedUser] = await db
    .update(users)
    .set({
      fullName: authUser.name?.trim() || user.fullName,
      email,
      neonAuthUserId: authUser.id,
      lastLoginAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, user.id))
    .returning();

  return updatedUser ?? user;
}

async function getAuthenticatedNeonUser(): Promise<NeonAuthUser | null> {
  try {
    const { data } = await auth.getSession();
    return data?.user
      ? {
          id: data.user.id,
          name: data.user.name,
          email: data.user.email,
          emailVerified: data.user.emailVerified,
        }
      : null;
  } catch (error) {
    console.error("Neon Auth session lookup failed", error);
    return null;
  }
}

export async function hasNeonAuthSession() {
  return Boolean(await getAuthenticatedNeonUser());
}

async function getActorForUser(userId: string): Promise<SessionActor | null> {
  const db = getDb();
  const [user] = await db
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      platformRole: platformMembers.role,
      platformMemberActive: platformMembers.isActive,
    })
    .from(users)
    .leftJoin(platformMembers, eq(platformMembers.userId, users.id))
    .where(and(eq(users.id, userId), eq(users.status, "active")))
    .limit(1);

  if (!user) {
    return null;
  }

  const memberships = await db
    .select({
      academyId: academyMemberships.academyId,
      academyName: academies.displayName,
      role: academyMemberships.role,
    })
    .from(academyMemberships)
    .innerJoin(academies, eq(academies.id, academyMemberships.academyId))
    .where(
      and(
        eq(academyMemberships.userId, user.userId),
        eq(academyMemberships.status, "active"),
      ),
    );

  return {
    userId: user.userId,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    platformRole: user.platformMemberActive ? user.platformRole : null,
    memberships,
  };
}

export async function getCurrentActor(): Promise<SessionActor | null> {
  const authUser = await getAuthenticatedNeonUser();
  if (!authUser) {
    return null;
  }

  try {
    const user = await syncDomainUser(authUser);
    return user ? getActorForUser(user.id) : null;
  } catch (error) {
    console.error("Domain user synchronization failed", error);
    return null;
  }
}

export async function revokeCurrentSession() {
  try {
    await auth.signOut();
  } catch (error) {
    console.error("Neon Auth sign out failed", error);
  }
}

export function isStaffRole(role: AcademyRole | null | undefined): role is AcademyStaffRole {
  return Boolean(role && ACADEMY_STAFF_ROLES.includes(role as AcademyStaffRole));
}

export function hasPlatformRole(
  actor: SessionActor,
  allowedRoles: readonly PlatformRole[] = [
    "platform_owner",
    "platform_admin",
    "platform_support",
  ],
) {
  return Boolean(actor.platformRole && allowedRoles.includes(actor.platformRole));
}

export function canAccessAcademy(
  actor: SessionActor,
  academyId: string,
  allowedRoles: readonly AcademyRole[] = ACADEMY_STAFF_ROLES,
) {
  if (actor.platformRole === "platform_owner" || actor.platformRole === "platform_admin") {
    return true;
  }

  return actor.memberships.some(
    (membership) =>
      membership.academyId === academyId &&
      membership.role !== "coach" &&
      allowedRoles.includes(membership.role),
  );
}

export async function requireAcademyAccess(
  academyId: string,
  allowedRoles: readonly AcademyRole[] = ACADEMY_STAFF_ROLES,
) {
  const actor = await getCurrentActor();

  if (!actor) {
    return {
      ok: false as const,
      status: 401 as const,
      error: "Necesitas iniciar sesión para continuar.",
    };
  }

  if (!canAccessAcademy(actor, academyId, allowedRoles)) {
    return {
      ok: false as const,
      status: 403 as const,
      error: "No tienes permisos para operar esta academia.",
    };
  }

  const [academy] = await getDb()
    .select({ status: academies.status })
    .from(academies)
    .where(eq(academies.id, academyId))
    .limit(1);

  if (!academy) {
    return {
      ok: false as const,
      status: 404 as const,
      error: "Academia no encontrada.",
    };
  }

  if (isAcademyAccessBlocked(academy.status)) {
    return {
      ok: false as const,
      status: 403 as const,
      error: "Esta academia está suspendida o archivada.",
    };
  }

  return {
    ok: true as const,
    actor,
    membership: actor.memberships.find((item) => item.academyId === academyId) ?? null,
  };
}

/** Academy lifecycle mutations require an active owner/admin membership in that exact tenant. */
export async function requireAcademyManagerAccess(academyId: string) {
  const access = await requireAcademyAccess(academyId, ["academy_owner", "academy_admin"]);
  if (!access.ok) return access;

  const membership = access.actor.memberships.find(
    (item) =>
      item.academyId === academyId &&
      (item.role === "academy_owner" || item.role === "academy_admin"),
  );
  if (!membership) {
    return {
      ok: false as const,
      status: 403 as const,
      error: "Solo el dueño o un administrador activo puede gestionar familias y matrículas.",
    };
  }

  return { ...access, membership };
}

export async function requirePlatformAccess(
  allowedRoles: readonly PlatformRole[] = [
    "platform_owner",
    "platform_admin",
    "platform_support",
  ],
) {
  const actor = await getCurrentActor();

  if (!actor) {
    return {
      ok: false as const,
      status: 401 as const,
      error: "Necesitas iniciar sesión para continuar.",
    };
  }

  if (!hasPlatformRole(actor, allowedRoles)) {
    return {
      ok: false as const,
      status: 403 as const,
      error: "No tienes permisos para acceder al control de plataforma.",
    };
  }

  return { ok: true as const, actor };
}
