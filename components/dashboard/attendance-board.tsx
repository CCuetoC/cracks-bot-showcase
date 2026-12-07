"use client";

import { Check, CircleAlert, Clock3, Minus, Save, UserRoundX } from "lucide-react";
import { useMemo, useState } from "react";
import type { getSessionRoster } from "@/lib/academy/queries";

type AttendanceStatus = "present" | "absent" | "late" | "excused" | "pending";

const statusMeta: Record<AttendanceStatus, { label: string; icon: typeof Check; className: string }> = {
  present: { label: "Presente", icon: Check, className: "bg-lime/10 text-lime" },
  absent: { label: "Falta", icon: UserRoundX, className: "bg-red/10 text-red" },
  late: { label: "Tarde", icon: Clock3, className: "bg-amber/10 text-amber" },
  excused: { label: "Justificada", icon: UserRoundX, className: "bg-blue/10 text-blue" },
  pending: { label: "Pendiente", icon: Minus, className: "bg-surface-raised text-subtle" },
};

function StatusButton({
  status,
  active,
  onClick,
}: {
  status: AttendanceStatus;
  active: boolean;
  onClick: () => void;
}) {
  const meta = statusMeta[status];
  const Icon = meta.icon;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={meta.label}
      aria-pressed={active}
      className={`flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-all ${
        active ? `${meta.className} ring-1 ring-current/30` : "text-subtle hover:bg-surface-raised hover:text-muted"
      }`}
    >
      <Icon size={13} strokeWidth={2} />
      <span className="hidden xl:inline">{meta.label}</span>
    </button>
  );
}

type Roster = NonNullable<Awaited<ReturnType<typeof getSessionRoster>>>;

export function AttendanceBoard({
  compact = false,
  academyId,
  session,
  roster,
}: {
  compact?: boolean;
  academyId: string | null;
  session: { id: string; sessionDate: string; startTime: string; endTime: string; groupName: string; location: string } | null;
  roster: Roster;
}) {
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>(
    Object.fromEntries(roster.map((player) => [player.id, player.status as AttendanceStatus])),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const visibleRoster = compact ? roster.slice(0, 6) : roster;

  const counts = useMemo(
    () =>
      Object.values(statuses).reduce(
        (result, status) => ({ ...result, [status]: result[status] + 1 }),
        { present: 0, absent: 0, late: 0, excused: 0, pending: 0 } as Record<AttendanceStatus, number>,
      ),
    [statuses],
  );

  const updateStatus = (id: string, status: AttendanceStatus) => {
    setSavedMessage(null);
    setStatuses((current) => ({ ...current, [id]: status }));
  };

  const saveAttendance = async () => {
    if (!academyId || !session) {
      setSavedMessage("No hay una sesión real seleccionada");
      return;
    }
    setIsSaving(true);
    setSavedMessage(null);

    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academyId,
          sessionId: session.id,
          entries: Object.entries(statuses).map(([athleteId, status]) => ({ athleteId, status })),
        }),
      });

      if (!response.ok) throw new Error("No se pudo guardar");
      const data = (await response.json()) as { persisted?: boolean };
      setSavedMessage(data.persisted ? "Asistencia guardada en Neon" : "No se pudo persistir la asistencia");
    } catch {
      setSavedMessage("No se pudo guardar; vuelve a intentar");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="surface-glow rounded-2xl border border-line">
      <div className="flex flex-col gap-4 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-lime" />
            <h2 className="text-base font-semibold text-ink">Pase de lista rápido</h2>
          </div>
          <p className="mt-1 text-sm text-muted">{session ? `${session.groupName} · ${session.sessionDate} · ${session.startTime.slice(0, 5)} · ${session.location}` : "No hay una sesión programada"}</p>
        </div>
        <button
          type="button"
          onClick={saveAttendance}
          disabled={isSaving || !session || !roster.length}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-lime px-3.5 text-xs font-semibold text-background transition-transform hover:scale-[1.02] disabled:cursor-wait disabled:opacity-70"
        >
          <Save size={14} />
          {isSaving ? "Guardando…" : "Guardar asistencia"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
        <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Estado</span>
        <span className="rounded-md bg-lime/10 px-2 py-1 text-xs text-lime">{counts.present} presentes</span>
        <span className="rounded-md bg-amber/10 px-2 py-1 text-xs text-amber">{counts.late} tarde</span>
        <span className="rounded-md bg-red/10 px-2 py-1 text-xs text-red">{counts.absent} faltas</span>
        <span className="rounded-md bg-blue/10 px-2 py-1 text-xs text-blue">{counts.excused} justificadas</span>
        <span className="rounded-md bg-surface-raised px-2 py-1 text-xs text-subtle">{counts.pending} pendientes</span>
        {savedMessage ? <span className="ml-auto text-xs text-muted">{savedMessage}</span> : null}
      </div>

      <div className="divide-y divide-line/80">
        {visibleRoster.map((player) => (
          <div key={player.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-surface-raised font-mono text-xs text-subtle">
              {String(player.number).padStart(2, "0")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{player.name}</span>
              <span className="block text-xs text-subtle">Ficha activa</span>
            </span>
            <div className="flex items-center gap-0.5 rounded-lg bg-surface-soft p-0.5">
              {(Object.keys(statusMeta) as AttendanceStatus[]).map((status) => (
                <StatusButton
                  key={status}
                  status={status}
                  active={statuses[player.id] === status}
                  onClick={() => updateStatus(player.id, status)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {compact ? (
        <div className="flex items-center justify-between border-t border-line px-4 py-3 sm:px-5">
          <span className="text-xs text-subtle">{roster.length} atletas en el plantel</span>
          <a href={academyId ? `/attendance?academyId=${academyId}` : "/attendance"} className="inline-flex items-center gap-1.5 text-xs font-medium text-blue hover:text-ink">
            Abrir lista completa <CircleAlert size={13} />
          </a>
        </div>
      ) : null}
      {!roster.length ? <div className="border-t border-line px-5 py-8 text-center text-sm text-muted">No hay atletas matriculados en esta sesión.</div> : null}
    </section>
  );
}
