import { Activity, ArrowLeft, ArrowUpRight, Building2, Settings2 } from "lucide-react";
import Link from "next/link";

const iconMap = { academies: Building2, support: Activity, settings: Settings2 };

export function PlatformPlaceholder({ section }: { section: keyof typeof iconMap }) {
  const Icon = iconMap[section];
  const copy = {
    academies: { title: "Academias", description: "El registro completo de academias, planes y administradores llegará aquí." },
    support: { title: "Registro de eventos", description: "Consulta los cambios y acciones administrativas recientes de la plataforma." },
    settings: { title: "Configuración de plataforma", description: "Gestiona planes, límites y defaults globales sin tocar la configuración de cada academia." },
  }[section];

  return <section className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center"><div className="w-full rounded-2xl border border-line bg-surface p-7 text-center sm:p-10"><span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-blue/10 text-blue"><Icon size={22} /></span><p className="mt-5 font-mono text-[10px] uppercase tracking-[0.18em] text-blue">Control de plataforma</p><h2 className="mt-2 text-2xl font-semibold text-ink">{copy.title}</h2><p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted">{copy.description}</p><div className="mt-7 flex flex-wrap items-center justify-center gap-3"><Link href="/platform" className="inline-flex items-center gap-2 rounded-lg border border-line-strong px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-blue/40"><ArrowLeft size={14} />Volver al resumen</Link><span className="inline-flex items-center gap-2 rounded-lg bg-blue/10 px-3.5 py-2.5 text-xs font-medium text-blue">En construcción <ArrowUpRight size={14} /></span></div></div></section>;
}
