import type { Metadata } from "next";
import { ActivationChecklist } from "@/components/dashboard/activation-checklist";
import { DashboardOverview } from "@/components/dashboard/dashboard-overview";
import { getAcademyActivity, getAcademyDebtReport, getAcademyOnboarding, getAcademyOverview, getSessionRoster } from "@/lib/academy/queries";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const metadata: Metadata = {
  title: "Resumen operativo",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const context = await resolveAcademyContext();
  if (!context) {
    return <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-12 text-center text-sm text-muted">Selecciona o crea una academia para comenzar.</div>;
  }

  const overview = await getAcademyOverview(context.academy.id);
  if (!overview) return <div className="rounded-2xl border border-red/20 bg-red/5 px-5 py-12 text-center text-sm text-red">No se pudo cargar la academia.</div>;
  const session = overview.todaySessions[0] ?? overview.nextSession;
  const [debt, activity, roster, onboarding] = await Promise.all([
    getAcademyDebtReport(context.academy.id),
    getAcademyActivity(context.academy.id),
    session ? getSessionRoster(context.academy.id, session.id) : Promise.resolve([]),
    getAcademyOnboarding(context.academy.id),
  ]);

  return <div className="space-y-6"><ActivationChecklist steps={onboarding} /><DashboardOverview overview={overview} debt={debt} activity={activity} roster={roster ?? []} academyId={context.academy.id} userName={context.actor.fullName} /></div>;
}
