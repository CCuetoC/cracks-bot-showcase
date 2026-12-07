import type { Metadata } from "next";
import { ActivityList } from "@/components/dashboard/activity-list";
import { AttendanceBoard } from "@/components/dashboard/attendance-board";
import { getAcademyActivity, getAcademyOverview, getSessionRoster } from "@/lib/academy/queries";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const metadata: Metadata = {
  title: "Asistencia",
};

export const dynamic = "force-dynamic";

export default async function AttendancePage() {
  const context = await resolveAcademyContext();
  if (!context) return <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-12 text-center text-sm text-muted">Selecciona una academia para pasar asistencia.</div>;
  const overview = await getAcademyOverview(context.academy.id);
  if (!overview) return <div className="rounded-2xl border border-red/20 bg-red/5 px-5 py-12 text-center text-sm text-red">No se pudo cargar la academia.</div>;
  const session = overview.todaySessions[0] ?? overview.nextSession;
  const [roster, activity] = await Promise.all([
    session ? getSessionRoster(context.academy.id, session.id) : Promise.resolve([]),
    getAcademyActivity(context.academy.id),
  ]);

  return (
    <div className="space-y-7">
      <section>
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-lime">Operación de cancha</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">Asistencia de hoy</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Marca el estado de cada atleta en dos toques. El bot de Telegram puede abrir esta misma operación para el personal autorizado.
        </p>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
        <AttendanceBoard academyId={context.academy.id} session={session} roster={roster ?? []} />
        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-surface p-5">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Siguiente sesión</p>
            <div className="mt-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-lg font-semibold text-ink">{session?.groupName ?? "Sin sesión"}</p>
                <p className="mt-1 text-sm text-muted">{session ? `${session.sessionDate} · ${session.startTime.slice(0, 5)} · ${session.location}` : "No hay sesiones programadas"}</p>
              </div>
              <span className="rounded-lg bg-blue/10 px-2.5 py-1.5 font-mono text-xs text-blue">{roster?.length ?? 0} atletas</span>
            </div>
            <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-surface-raised">
              <div className="h-full rounded-full bg-blue" style={{ width: `${roster?.length ? Math.round((roster.filter((row) => row.status !== "pending").length / roster.length) * 100) : 0}%` }} />
            </div>
            <p className="mt-2 text-xs text-subtle">{roster?.length ? `${Math.round((roster.filter((row) => row.status !== "pending").length / roster.length) * 100)}% marcado` : "Sin roster"}</p>
          </section>
          <ActivityList items={activity} />
        </div>
      </div>
    </div>
  );
}
