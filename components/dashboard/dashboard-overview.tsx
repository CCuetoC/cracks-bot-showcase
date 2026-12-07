import { ArrowUpRight, CalendarDays, CircleDollarSign, ClipboardCheck, Database, UsersRound } from "lucide-react";
import Link from "next/link";
import { ActivityList } from "@/components/dashboard/activity-list";
import { AttendanceBoard } from "@/components/dashboard/attendance-board";
import { DebtTable } from "@/components/dashboard/debt-table";
import { StatCard } from "@/components/dashboard/stat-card";
import type { getAcademyActivity, getAcademyDebtReport, getAcademyOverview, getSessionRoster } from "@/lib/academy/queries";
import { uiCopy } from "@/lib/ui/copy";

type Overview = NonNullable<Awaited<ReturnType<typeof getAcademyOverview>>>;
type Debt = Awaited<ReturnType<typeof getAcademyDebtReport>>;
type Activity = Awaited<ReturnType<typeof getAcademyActivity>>;
type Roster = NonNullable<Awaited<ReturnType<typeof getSessionRoster>>>;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-PE", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
}

function money(value: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", maximumFractionDigits: 0 }).format(value);
}

export function DashboardOverview({
  overview,
  debt,
  activity,
  roster,
  academyId,
  userName,
}: {
  overview: Overview;
  debt: Debt;
  activity: Activity;
  roster: Roster;
  academyId: string;
  userName: string;
}) {
  const session = overview.todaySessions[0] ?? overview.nextSession;
  return (
    <div className="space-y-7">
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-lime">{formatDate(overview.today)}</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink">Hola, {userName.split(" ")[0]}.</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
            Aquí tienes lo que necesita atención antes de que empiece el siguiente entrenamiento.
          </p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-blue/20 bg-blue/5 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-blue">
            <Database size={12} aria-hidden="true" />
            {uiCopy.liveData}
          </span>
        </div>
        <Link
          href={`/attendance?academyId=${academyId}`}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink transition-colors hover:border-lime/40 hover:bg-lime/5"
        >
          <ClipboardCheck size={15} className="text-lime" />
          Abrir operación de hoy
          <ArrowUpRight size={14} className="text-subtle" />
        </Link>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Asistencia hoy" value={overview.attendancePercent === null ? "—" : `${overview.attendancePercent}%`} detail={overview.todaySessions.length ? `${overview.todaySessions.length} sesiones` : "Sin sesiones"} icon={ClipboardCheck} accent="lime" />
        <StatCard label="Atletas activos" value={String(overview.activeAthletes)} detail={`en ${overview.activeGroups} grupos`} icon={UsersRound} accent="blue" />
        <StatCard label="Por cobrar" value={money(overview.debtTotal)} detail={`${overview.debtAthletes} atletas`} icon={CircleDollarSign} accent="amber" />
        <StatCard label="Próxima clase" value={session?.startTime ? session.startTime.slice(0, 5) : "—"} detail={session ? `${session.groupName} · ${session.location}` : "Sin sesiones"} icon={CalendarDays} accent="red" />
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.22fr)_minmax(330px,0.78fr)]">
        <AttendanceBoard compact academyId={academyId} session={session} roster={roster} />
        <ActivityList items={activity} />
      </section>

      <DebtTable rows={debt} limit={4} />
    </div>
  );
}
