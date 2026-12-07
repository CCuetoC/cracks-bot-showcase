import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { trainingGroups } from "@/db/schema";
import { requireAcademyAccess } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/audit";

export const runtime = "nodejs";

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
  if (!access.ok) {
    return Response.json({ error: access.error }, { status: access.status });
  }

  try {
    const groups = await getDb()
      .select({
        id: trainingGroups.id,
        name: trainingGroups.name,
        category: trainingGroups.category,
        monthlyFee: trainingGroups.monthlyFee,
        coachUserId: trainingGroups.coachUserId,
        isActive: trainingGroups.isActive,
      })
      .from(trainingGroups)
      .where(eq(trainingGroups.academyId, academyId))
      .orderBy(asc(trainingGroups.name));

    return Response.json({ ok: true, groups });
  } catch (error) {
    console.error("Training group listing failed", error);
    return Response.json({ error: "No se pudieron cargar los grupos." }, { status: 503 });
  }
}

const createGroupSchema = z.object({
  academyId: z.string().uuid(),
  name: z.string().trim().min(2).max(100),
  category: z.string().trim().min(1).max(40),
  monthlyFee: z.coerce.number().positive().max(100000).default(180),
  coachUserId: z.string().uuid().nullable().optional(),
});

const updateGroupSchema = createGroupSchema.partial().extend({
  academyId: z.string().uuid(),
  id: z.string().uuid(),
  isActive: z.boolean().optional(),
});

export async function POST(request: Request) {
  const parsed = createGroupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "El grupo no tiene el formato esperado.", details: parsed.error.flatten() }, { status: 400 });
  }

  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    const [group] = await getDb()
      .insert(trainingGroups)
      .values({
        academyId: parsed.data.academyId,
        name: parsed.data.name,
        category: parsed.data.category,
        monthlyFee: parsed.data.monthlyFee.toFixed(2),
        coachUserId: parsed.data.coachUserId ?? null,
      })
      .returning();

    if (!group) return Response.json({ error: "No se pudo crear el grupo." }, { status: 503 });
    await writeAuditLog({
      scope: "academy",
      academyId: group.academyId,
      actorUserId: access.actor.userId,
      action: "group.created",
      entityType: "training_group",
      entityId: group.id,
    });
    return Response.json({ ok: true, group }, { status: 201 });
  } catch (error) {
    console.error("Training group creation failed", error);
    return Response.json({ error: "No se pudo crear el grupo. Revisa si el nombre ya existe." }, { status: 409 });
  }
}

export async function PATCH(request: Request) {
  const parsed = updateGroupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "La actualización del grupo no es válida.", details: parsed.error.flatten() }, { status: 400 });
  }

  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const { id, academyId, ...input } = parsed.data;
  const changes = {
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.category === undefined ? {} : { category: input.category }),
    ...(input.monthlyFee === undefined ? {} : { monthlyFee: input.monthlyFee.toFixed(2) }),
    ...(input.coachUserId === undefined ? {} : { coachUserId: input.coachUserId }),
    ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
  };

  try {
    const [group] = await getDb()
      .update(trainingGroups)
      .set(changes)
      .where(and(eq(trainingGroups.id, id), eq(trainingGroups.academyId, academyId)))
      .returning();
    if (!group) return Response.json({ error: "Grupo no encontrado." }, { status: 404 });

    await writeAuditLog({
      scope: "academy",
      academyId,
      actorUserId: access.actor.userId,
      action: "group.updated",
      entityType: "training_group",
      entityId: group.id,
      metadata: { changes },
    });
    return Response.json({ ok: true, group });
  } catch (error) {
    console.error("Training group update failed", error);
    return Response.json({ error: "No se pudo actualizar el grupo." }, { status: 409 });
  }
}
