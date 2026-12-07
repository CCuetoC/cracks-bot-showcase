import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { generateSessions } from "@/lib/schedules";
import { requireAcademyAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

const generateSchema = z.object({
  academyId: z.string().uuid(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = generateSchema.safeParse(body);

  if (!parsed.success || parsed.data.from > parsed.data.to) {
    return Response.json(
      { error: "El rango para generar sesiones no es válido." },
      { status: 400 },
    );
  }

  const access = await requireAcademyAccess(parsed.data.academyId, [
    "academy_owner",
    "academy_admin",
  ]);
  if (!access.ok) {
    return Response.json({ error: access.error }, { status: access.status });
  }

  try {
    const result = await generateSessions(parsed.data);
    await writeAuditLog({
      scope: "academy",
      academyId: parsed.data.academyId,
      actorUserId: access.actor.userId,
      action: "sessions.generated",
      entityType: "training_session",
      metadata: { from: parsed.data.from, to: parsed.data.to, ...result },
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error("Session generation failed", error);
    return Response.json({ error: "No se pudieron generar las sesiones." }, { status: 503 });
  }
}
