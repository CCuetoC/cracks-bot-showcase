import { z } from "zod";
import { ACTIVE_ACADEMY_COOKIE, resolveAcademyContext } from "@/lib/auth/tenant";
import { requireAcademyAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

const contextSchema = z.object({ academyId: z.string().uuid() });

export async function GET() {
  const context = await resolveAcademyContext();
  if (!context) return Response.json({ error: "No hay una academia activa." }, { status: 404 });

  return Response.json({
    ok: true,
    academy: {
      id: context.academy.id,
      displayName: context.academy.displayName,
      slug: context.academy.slug,
      timezone: context.academy.timezone,
    },
    role: context.membership?.role ?? context.actor.platformRole,
    academies: context.actor.memberships,
  });
}

export async function POST(request: Request) {
  const parsed = contextSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "academyId debe ser un UUID válido." }, { status: 400 });
  }

  const access = await requireAcademyAccess(parsed.data.academyId, [
    "academy_owner",
    "academy_admin",
    "finance",
    "viewer",
  ]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const response = Response.json({ ok: true, academyId: parsed.data.academyId });
  response.headers.append(
    "Set-Cookie",
    `${ACTIVE_ACADEMY_COOKIE}=${parsed.data.academyId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=15552000${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
  );
  return response;
}
