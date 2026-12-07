import { randomBytes, createHash } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { academyInvitations, academyRoleEnum, athletes } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { requireAcademyAccess } from "@/lib/auth/session";
import { getAppUrl, getTelegramBotUsername } from "@/lib/config/env";

export const runtime = "nodejs";

const inviteSchema = z.object({
  academyId: z.string().uuid(),
  role: z.enum(academyRoleEnum.enumValues),
  email: z.string().trim().email().transform((value) => value.toLowerCase()).nullable().optional(),
  athleteId: z.string().uuid().nullable().optional(),
});

const staffRoles = ["academy_admin", "finance", "viewer"] as const;

function canInvite(role: string | null | undefined, requested: string) {
  if (role === "academy_owner" || role === "platform_owner" || role === "platform_admin") {
    return requested !== "academy_owner" && requested !== "coach";
  }
  if (role === "academy_admin") {
    return requested !== "academy_owner" && requested !== "academy_admin" && requested !== "coach";
  }
  return false;
}

export async function GET(request: Request) {
  const academyId = new URL(request.url).searchParams.get("academyId");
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
    const invitations = await getDb()
      .select({
        id: academyInvitations.id,
        email: academyInvitations.email,
        role: academyInvitations.role,
        athleteId: academyInvitations.athleteId,
        status: academyInvitations.status,
        expiresAt: academyInvitations.expiresAt,
        acceptedAt: academyInvitations.acceptedAt,
        createdAt: academyInvitations.createdAt,
        athleteName: athletes.firstName,
        athleteLastName: athletes.lastName,
      })
      .from(academyInvitations)
      .leftJoin(athletes, eq(athletes.id, academyInvitations.athleteId))
      .where(eq(academyInvitations.academyId, academyId))
      .orderBy(asc(academyInvitations.status), asc(academyInvitations.createdAt));

    return Response.json({ ok: true, invitations });
  } catch (error) {
    console.error("Academy invitation listing failed", error);
    return Response.json({ error: "No se pudieron cargar las invitaciones." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "La invitación no tiene el formato esperado.", details: parsed.error.flatten() }, { status: 400 });
  }

  const input = parsed.data;
  const access = await requireAcademyAccess(input.academyId, [
    "academy_owner",
    "academy_admin",
  ]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  if (!canInvite(access.membership?.role ?? access.actor.platformRole, input.role)) {
    return Response.json({ error: "Tu rol no puede crear este tipo de invitación." }, { status: 403 });
  }

  const telegramRole = input.role === "guardian" || input.role === "athlete";
  const isStaff = (staffRoles as readonly string[]).includes(input.role);
  if (telegramRole && !input.athleteId) {
    return Response.json({ error: "Las invitaciones de Telegram deben indicar un atleta." }, { status: 400 });
  }
  if (isStaff && !input.email) {
    return Response.json({ error: "Las invitaciones de personal requieren un correo." }, { status: 400 });
  }
  if (input.role === "academy_owner") {
    return Response.json({ error: "El owner se crea desde el control de plataforma." }, { status: 400 });
  }

  const db = getDb();
  try {
    if (input.athleteId) {
      const [athlete] = await db
        .select({ id: athletes.id })
        .from(athletes)
        .where(and(eq(athletes.id, input.athleteId), eq(athletes.academyId, input.academyId), eq(athletes.isActive, true)))
        .limit(1);
      if (!athlete) return Response.json({ error: "El atleta no pertenece a la academia." }, { status: 404 });
    }

    const token = randomBytes(24).toString("base64url");
    const [invitation] = await db
      .insert(academyInvitations)
      .values({
        academyId: input.academyId,
        email: telegramRole ? null : input.email ?? null,
        role: input.role,
        athleteId: input.athleteId ?? null,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        invitedByUserId: access.actor.userId,
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      })
      .returning({ id: academyInvitations.id, expiresAt: academyInvitations.expiresAt });

    if (!invitation) return Response.json({ error: "No se pudo crear la invitación." }, { status: 503 });

    await writeAuditLog({
      scope: "academy",
      academyId: input.academyId,
      actorUserId: access.actor.userId,
      action: "invitation.created",
      entityType: "academy_invitation",
      entityId: invitation.id,
      metadata: { role: input.role, hasEmail: Boolean(input.email), hasAthlete: Boolean(input.athleteId) },
    });

    const botUsername = getTelegramBotUsername();
    return Response.json({
      ok: true,
      invitation,
      channel: telegramRole ? "telegram" : "web",
      deepLink: telegramRole && botUsername ? `https://t.me/${botUsername}?start=${token}` : null,
      webInviteUrl: isStaff ? new URL(`/login?invitation=${invitation.id}`, getAppUrl()).toString() : null,
    }, { status: 201 });
  } catch (error) {
    console.error("Academy invitation creation failed", error);
    return Response.json({ error: "No se pudo crear la invitación." }, { status: 409 });
  }
}
