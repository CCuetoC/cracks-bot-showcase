import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { academies, academySettings } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { requireAcademyAccess } from "@/lib/auth/session";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const runtime = "nodejs";

const settingsSchema = z.object({
  academyId: z.string().uuid(),
  displayName: z.string().trim().min(2).max(120).optional(),
  legalName: z.string().trim().min(2).max(180).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  contactEmail: z.string().trim().email().nullable().optional(),
  contactPhone: z.string().trim().max(32).nullable().optional(),
  defaultMonthlyFee: z.coerce.number().positive().max(100000).optional(),
  billingDay: z.coerce.number().int().min(1).max(28).optional(),
  yapeDisplayName: z.string().trim().max(120).nullable().optional(),
  yapePhone: z.string().trim().max(32).nullable().optional(),
  plinDisplayName: z.string().trim().max(120).nullable().optional(),
  plinPhone: z.string().trim().max(32).nullable().optional(),
});

async function loadSettings(academyId: string) {
  const [row] = await getDb()
    .select({
      academy: academies,
      settings: academySettings,
    })
    .from(academies)
    .leftJoin(academySettings, eq(academySettings.academyId, academies.id))
    .where(eq(academies.id, academyId))
    .limit(1);
  return row ?? null;
}

export async function GET(request: Request) {
  const academyId = new URL(request.url).searchParams.get("academyId");
  const context = academyId
    ? null
    : await resolveAcademyContext();
  const targetAcademyId = academyId ?? context?.academy.id;
  if (!targetAcademyId) return Response.json({ error: "No hay una academia activa." }, { status: 400 });

  const access = await requireAcademyAccess(targetAcademyId, [
    "academy_owner",
    "academy_admin",
    "finance",
    "viewer",
  ]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const row = await loadSettings(targetAcademyId);
  if (!row) return Response.json({ error: "Academia no encontrada." }, { status: 404 });
  return Response.json({ ok: true, ...row });
}

export async function PATCH(request: Request) {
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "La configuración no es válida.", details: parsed.error.flatten() }, { status: 400 });
  }

  const input = parsed.data;
  const access = await requireAcademyAccess(input.academyId, ["academy_owner", "academy_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const db = getDb();
  try {
    const academyChanges = {
      ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
      ...(input.legalName === undefined ? {} : { legalName: input.legalName }),
      ...(input.timezone === undefined ? {} : { timezone: input.timezone }),
      ...(input.contactEmail === undefined ? {} : { contactEmail: input.contactEmail }),
      ...(input.contactPhone === undefined ? {} : { contactPhone: input.contactPhone }),
      updatedAt: new Date(),
    };
    await db.update(academies).set(academyChanges).where(eq(academies.id, input.academyId));

    await db
      .insert(academySettings)
      .values({
        academyId: input.academyId,
        defaultMonthlyFee: input.defaultMonthlyFee?.toFixed(2) ?? "180.00",
        billingDay: input.billingDay ?? 5,
        yapeDisplayName: input.yapeDisplayName ?? null,
        yapePhone: input.yapePhone ?? null,
        plinDisplayName: input.plinDisplayName ?? null,
        plinPhone: input.plinPhone ?? null,
      })
      .onConflictDoUpdate({
        target: academySettings.academyId,
        set: {
          ...(input.defaultMonthlyFee === undefined ? {} : { defaultMonthlyFee: input.defaultMonthlyFee.toFixed(2) }),
          ...(input.billingDay === undefined ? {} : { billingDay: input.billingDay }),
          ...(input.yapeDisplayName === undefined ? {} : { yapeDisplayName: input.yapeDisplayName }),
          ...(input.yapePhone === undefined ? {} : { yapePhone: input.yapePhone }),
          ...(input.plinDisplayName === undefined ? {} : { plinDisplayName: input.plinDisplayName }),
          ...(input.plinPhone === undefined ? {} : { plinPhone: input.plinPhone }),
          updatedAt: new Date(),
        },
      });

    await writeAuditLog({
      scope: "academy",
      academyId: input.academyId,
      actorUserId: access.actor.userId,
      action: "academy.settings_updated",
      entityType: "academy",
      entityId: input.academyId,
      metadata: { changedFields: Object.keys(input).filter((key) => key !== "academyId") },
    });

    const row = await loadSettings(input.academyId);
    return Response.json({ ok: true, ...row });
  } catch (error) {
    console.error("Academy settings update failed", error);
    return Response.json({ error: "No se pudo actualizar la configuración." }, { status: 409 });
  }
}
