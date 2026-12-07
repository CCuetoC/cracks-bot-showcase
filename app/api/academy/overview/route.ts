import { z } from "zod";
import { getAcademyActivity, getAcademyDebtReport, getAcademyOverview, getSessionRoster } from "@/lib/academy/queries";
import { requireAcademyAccess } from "@/lib/auth/session";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const runtime = "nodejs";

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
    const overview = await getAcademyOverview(academyId);
    if (!overview) return Response.json({ error: "Academia no encontrada." }, { status: 404 });
    const firstSession = overview.todaySessions[0] ?? overview.nextSession;
    const [debt, activity, roster] = await Promise.all([
      getAcademyDebtReport(academyId),
      getAcademyActivity(academyId),
      firstSession ? getSessionRoster(academyId, firstSession.id) : Promise.resolve([]),
    ]);

    return Response.json({ ok: true, overview, debt: debt.slice(0, 8), activity, roster, role: access.membership?.role ?? access.actor.platformRole });
  } catch (error) {
    console.error("Academy overview loading failed", error);
    return Response.json({ error: "No se pudo cargar el resumen de la academia." }, { status: 503 });
  }
}
