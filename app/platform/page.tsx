import type { Metadata } from "next";
import { Activity, Building2, CircleDollarSign, CreditCard, UsersRound } from "lucide-react";
import { AcademyControl } from "@/components/platform/academy-control-clean";
import { getPlatformAcademies, getPlatformSummary } from "@/lib/platform/queries";
import { getCurrentActor } from "@/lib/auth/session";
import { uiCopy } from "@/lib/ui/copy";

export const metadata: Metadata = {
  title: "Control de plataforma",
};

export const dynamic = "force-dynamic";

export default async function PlatformDashboardPage() {
  const [summary, academies, actor] = await Promise.all([
    getPlatformSummary(),
    getPlatformAcademies(),
    getCurrentActor(),
  ]);
  const canMutate = actor?.platformRole === "platform_owner" || actor?.platformRole === "platform_admin";

  return (
    <div className="space-y-7">
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="font-mono text-[11px] uppercase tracking-[0.18em] text-blue">Tu espacio de plataforma</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">El pulso de Cracks-Bot</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Administra academias y revisa la operación real de cada una.</p></div><span className="inline-flex h-10 items-center gap-2 rounded-lg border border-blue/25 bg-blue/5 px-3.5 text-xs font-semibold text-blue"><Activity size={15} aria-hidden="true" />{uiCopy.liveData}</span></section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><article className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-center justify-between"><span className="text-xs text-subtle">Academias activas</span><Building2 size={16} className="text-blue" /></div><p className="mt-3 text-2xl font-semibold text-ink">{summary.activeAcademies}</p><p className="mt-1 text-xs text-muted">de {summary.academies} registradas</p></article><article className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-center justify-between"><span className="text-xs text-subtle">Usuarios</span><UsersRound size={16} className="text-lime" /></div><p className="mt-3 text-2xl font-semibold text-ink">{summary.users}</p><p className="mt-1 text-xs text-muted">identidades registradas</p></article><article className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-center justify-between"><span className="text-xs text-subtle">Volumen conciliado</span><CircleDollarSign size={16} className="text-amber" /></div><p className="mt-3 text-2xl font-semibold text-ink">S/ {summary.reconciledVolume.toFixed(2)}</p><p className="mt-1 text-xs text-muted">comprobantes verificados</p></article><article className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-center justify-between"><span className="text-xs text-subtle">Extracciones con confianza ≥80%</span><CreditCard size={16} className="text-blue" /></div><p className="mt-3 text-2xl font-semibold text-ink">{summary.aiAccuracy === null ? "—" : `${summary.aiAccuracy}%`}</p><p className="mt-1 text-xs text-muted">{summary.aiReceipts} comprobantes analizados</p></article></section>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5"><div className="flex items-center gap-2 border-b border-line pb-4"><Building2 size={15} className="text-blue" aria-hidden="true" /><div><h2 className="text-base font-semibold text-ink">Academias de la plataforma</h2><p className="mt-1 text-sm text-muted">Alta, estado, propietario y miembros de cada academia.</p></div></div><div className="pt-5"><AcademyControl initialAcademies={academies} canMutate={canMutate} /></div></section>
    </div>
  );
}
