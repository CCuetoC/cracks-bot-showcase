import { randomBytes } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  academyInvitations,
  academyMemberships,
  academySettings,
  academyStatusEnum,
  academySubscriptions,
  academies,
  athletes,
  users,
} from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { requirePlatformAccess } from "@/lib/auth/session";
import { getAppUrl } from "@/lib/config/env";

export const runtime = "nodejs";

const academyInputSchema = z.object({
  legalName: z.string().trim().min(2).max(180),
  displayName: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  ownerEmail: z.string().trim().email().transform((value) => value.toLowerCase()),
  ownerName: z.string().trim().min(2).max(160).optional(),
  timezone: z.string().trim().min(1).max(64).default("America/Lima"),
  currency: z.string().trim().length(3).toUpperCase().default("PEN"),
  defaultMonthlyFee: z.coerce.number().positive().max(100000).default(180),
  billingDay: z.coerce.number().int().min(1).max(28).default(5),
});

const patchSchema = z.object({
  id: z.string().uuid(),
  legalName: z.string().trim().min(2).max(180).optional(),
  displayName: z.string().trim().min(2).max(120).optional(),
  contactEmail: z.string().trim().email().nullable().optional(),
  contactPhone: z.string().trim().max(32).nullable().optional(),
  status: z.enum(academyStatusEnum.enumValues).optional(),
});

export async function GET() {
  const access = await requirePlatformAccess();
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: academies.id,
        legalName: academies.legalName,
        displayName: academies.displayName,
        slug: academies.slug,
        status: academies.status,
        timezone: academies.timezone,
        currency: academies.currency,
        contactEmail: academies.contactEmail,
        contactPhone: academies.contactPhone,
        createdAt: academies.createdAt,
        plan: academySubscriptions.plan,
        subscriptionStatus: academySubscriptions.status,
        trialEndsAt: academySubscriptions.trialEndsAt,
      })
      .from(academies)
      .leftJoin(academySubscriptions, eq(academySubscriptions.academyId, academies.id));

    const enriched = await Promise.all(
      rows.map(async (academy) => {
        const [memberCount] = await db
          .select({ value: count() })
          .from(academyMemberships)
          .where(eq(academyMemberships.academyId, academy.id));
        const [athleteCount] = await db
          .select({ value: count() })
          .from(athletes)
          .where(eq(athletes.academyId, academy.id));

        return {
          ...academy,
          memberCount: Number(memberCount?.value ?? 0),
          athleteCount: Number(athleteCount?.value ?? 0),
        };
      }),
    );

    return Response.json({ ok: true, academies: enriched });
  } catch (error) {
    console.error("Platform academy listing failed", error);
    return Response.json({ error: "No se pudieron cargar las academias." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const access = await requirePlatformAccess(["platform_owner", "platform_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const parsed = academyInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: "Los datos de la academia no son válidos.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const input = parsed.data;
  const db = getDb();
  try {
    const [academy] = await db
      .insert(academies)
      .values({
        legalName: input.legalName,
        displayName: input.displayName,
        slug: input.slug,
        timezone: input.timezone,
        currency: input.currency,
        contactEmail: input.ownerEmail,
        createdByUserId: access.actor.userId,
      })
      .returning();

    if (!academy) return Response.json({ error: "No se pudo crear la academia." }, { status: 503 });

    await db.insert(academySettings).values({
      academyId: academy.id,
      defaultMonthlyFee: input.defaultMonthlyFee.toFixed(2),
      billingDay: input.billingDay,
    });
    await db.insert(academySubscriptions).values({
      academyId: academy.id,
      plan: "starter",
      status: "trialing",
      monthlyPrice: "0",
      trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    const [existingOwner] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.ownerEmail))
      .limit(1);

    let ownerMembership: string | null = null;
    let invitationId: string | null = null;
    if (existingOwner) {
      const [membership] = await db
        .insert(academyMemberships)
        .values({
          academyId: academy.id,
          userId: existingOwner.id,
          role: "academy_owner",
          status: "active",
          invitedByUserId: access.actor.userId,
          acceptedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [academyMemberships.academyId, academyMemberships.userId],
          set: { role: "academy_owner", status: "active", updatedAt: new Date() },
        })
        .returning({ id: academyMemberships.id });
      ownerMembership = membership?.id ?? null;
    } else {
      const [invitation] = await db
        .insert(academyInvitations)
        .values({
          academyId: academy.id,
          email: input.ownerEmail,
          role: "academy_owner",
          tokenHash: randomBytes(32).toString("hex"),
          invitedByUserId: access.actor.userId,
          expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        })
        .returning({ id: academyInvitations.id });
      invitationId = invitation?.id ?? null;
    }

    await writeAuditLog({
      scope: "platform",
      actorUserId: access.actor.userId,
      action: "academy.created",
      entityType: "academy",
      entityId: academy.id,
      metadata: { slug: academy.slug, ownerEmail: input.ownerEmail },
    });

    const ownerLoginUrl = new URL("/login", getAppUrl());
    if (invitationId) ownerLoginUrl.searchParams.set("invitation", invitationId);

    return Response.json(
      { ok: true, academy, ownerMembership, invitationId, ownerLoginUrl: ownerLoginUrl.toString() },
      { status: 201 },
    );
  } catch (error) {
    console.error("Platform academy creation failed", error);
    return Response.json(
      { error: "No se pudo crear la academia. Revisa si el slug ya está en uso." },
      { status: 409 },
    );
  }
}

export async function PATCH(request: Request) {
  const access = await requirePlatformAccess(["platform_owner", "platform_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "La actualización no es válida.", details: parsed.error.flatten() }, { status: 400 });
  }

  const { id, ...changes } = parsed.data;
  try {
    const [academy] = await getDb()
      .update(academies)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(academies.id, id))
      .returning();

    if (!academy) return Response.json({ error: "Academia no encontrada." }, { status: 404 });

    await writeAuditLog({
      scope: "platform",
      actorUserId: access.actor.userId,
      action: "academy.updated",
      entityType: "academy",
      entityId: academy.id,
      metadata: { changes },
    });

    return Response.json({ ok: true, academy });
  } catch (error) {
    console.error("Platform academy update failed", error);
    return Response.json({ error: "No se pudo actualizar la academia." }, { status: 409 });
  }
}
