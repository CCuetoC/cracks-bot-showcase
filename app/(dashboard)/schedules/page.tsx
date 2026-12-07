import type { Metadata } from "next";
import { ScheduleManager } from "@/components/schedules/schedule-manager";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const metadata: Metadata = {
  title: "Horarios y calendario",
};

export const dynamic = "force-dynamic";

export default async function SchedulesPage() {
  const context = await resolveAcademyContext();
  if (!context) return <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-12 text-center text-sm text-muted">Selecciona una academia para configurar horarios.</div>;

  return (
    <div className="space-y-7">
      <section>
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-blue">Planificación deportiva</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">Horarios y calendario</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Configura los turnos semanales de cada grupo y genera las sesiones que usarán profesores, atletas y apoderados.
        </p>
      </section>
      <ScheduleManager academyId={context.academy.id} timezone={context.academy.timezone} />
    </div>
  );
}
