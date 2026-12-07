"use client";

import { AlertTriangle, CalendarDays, Check, ChevronRight, Clock3, MapPin, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GroupManager } from "@/components/schedules/group-manager";
import { sessionStatusLabel } from "@/lib/ui/copy";

type Group = {
  id: string;
  name: string;
  category: string;
  monthlyFee: string;
  coachUserId: string | null;
  isActive?: boolean;
};

type Schedule = {
  id: string;
  groupId: string;
  groupName: string;
  category: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  location: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  isActive: boolean;
};

type Session = {
  id: string;
  scheduleId: string | null;
  groupId: string;
  groupName: string;
  category: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  location: string;
  status: "scheduled" | "completed" | "cancelled";
};

type ScheduleException = {
  id: string;
  scheduleId: string;
  exceptionDate: string;
  type: "cancelled" | "rescheduled";
  replacementDate: string | null;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  reason: string | null;
};

const days = [
  { value: 1, label: "Lunes", short: "LUN" },
  { value: 2, label: "Martes", short: "MAR" },
  { value: 3, label: "Miércoles", short: "MIÉ" },
  { value: 4, label: "Jueves", short: "JUE" },
  { value: 5, label: "Viernes", short: "VIE" },
  { value: 6, label: "Sábado", short: "SÁB" },
  { value: 7, label: "Domingo", short: "DOM" },
];

const demoGroups: Group[] = [
  { id: "demo-sub12", name: "Sub-12", category: "Formativo", monthlyFee: "180", coachUserId: null },
  { id: "demo-sub15", name: "Sub-15", category: "Formativo", monthlyFee: "200", coachUserId: null },
  { id: "demo-adultos", name: "Adultos", category: "Competitivo", monthlyFee: "220", coachUserId: null },
];

const demoSchedules: Schedule[] = [
  {
    id: "demo-schedule-1",
    groupId: "demo-sub12",
    groupName: "Sub-12",
    category: "Formativo",
    dayOfWeek: 2,
    startTime: "16:00",
    endTime: "17:30",
    location: "Cancha 2",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveUntil: null,
    isActive: true,
  },
  {
    id: "demo-schedule-2",
    groupId: "demo-sub12",
    groupName: "Sub-12",
    category: "Formativo",
    dayOfWeek: 4,
    startTime: "16:00",
    endTime: "17:30",
    location: "Cancha 2",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveUntil: null,
    isActive: true,
  },
  {
    id: "demo-schedule-3",
    groupId: "demo-sub15",
    groupName: "Sub-15",
    category: "Formativo",
    dayOfWeek: 6,
    startTime: "17:30",
    endTime: "19:00",
    location: "Cancha 1",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveUntil: null,
    isActive: true,
  },
];

const dayLabel = (dayOfWeek: number) => days.find((day) => day.value === dayOfWeek)?.label ?? "Día";

function dateAfter(daysToAdd: number) {
  const date = new Date();
  date.setDate(date.getDate() + daysToAdd);
  return date.toISOString().slice(0, 10);
}

function formatDate(value: string, timezone: string) {
  return new Intl.DateTimeFormat("es-PE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: timezone,
  })
    .format(new Date(`${value}T12:00:00`))
    .replace(".", "");
}

export function ScheduleManager({ academyId, timezone = "America/Lima" }: { academyId?: string | null; timezone?: string }) {
  const isDemo = !academyId;
  const [groups, setGroups] = useState<Group[]>(isDemo ? demoGroups : []);
  const [schedules, setSchedules] = useState<Schedule[]>(isDemo ? demoSchedules : []);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [exceptions, setExceptions] = useState<ScheduleException[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState(isDemo ? demoGroups[0].id : "");
  const [dayOfWeek, setDayOfWeek] = useState("2");
  const [startTime, setStartTime] = useState("16:00");
  const [endTime, setEndTime] = useState("17:30");
  const [location, setLocation] = useState("Cancha 2");
  const [effectiveFrom, setEffectiveFrom] = useState(dateAfter(0));
  const [isLoading, setIsLoading] = useState(Boolean(academyId));
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [exceptionScheduleId, setExceptionScheduleId] = useState("");
  const [exceptionDate, setExceptionDate] = useState(dateAfter(7));
  const [exceptionType, setExceptionType] = useState<"cancelled" | "rescheduled">("cancelled");
  const [replacementDate, setReplacementDate] = useState(dateAfter(8));
  const [exceptionReason, setExceptionReason] = useState("");

  const loadData = useCallback(async () => {
    if (!academyId) return;
    try {
      const [groupsResponse, schedulesResponse] = await Promise.all([
        fetch(`/api/groups?academyId=${academyId}`),
        fetch(`/api/schedules?academyId=${academyId}`),
      ]);
      if (!groupsResponse.ok || !schedulesResponse.ok) throw new Error("No se pudo cargar el calendario.");
      const groupData = (await groupsResponse.json()) as { groups: Group[] };
      const scheduleData = (await schedulesResponse.json()) as {
        schedules: Schedule[];
        sessions: Session[];
        exceptions?: ScheduleException[];
      };
      setGroups(groupData.groups);
      setSchedules(scheduleData.schedules);
      setSessions(scheduleData.sessions);
      setExceptions(scheduleData.exceptions ?? []);
      setSelectedGroupId((current) => current || groupData.groups[0]?.id || "");
      setExceptionScheduleId((current) => current || scheduleData.schedules[0]?.id || "");
    } catch {
      setMessage("No se pudo cargar el calendario. Intenta nuevamente.");
    } finally {
      setIsLoading(false);
    }
  }, [academyId]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadData();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadData]);

  const groupedSchedules = useMemo(
    () =>
      schedules.reduce<Record<string, Schedule[]>>((result, schedule) => {
        const key = schedule.groupName;
        result[key] = [...(result[key] ?? []), schedule];
        return result;
      }, {}),
    [schedules],
  );

  const saveSchedule = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setMessage(null);
    const selectedGroup = groups.find((group) => group.id === selectedGroupId);

    if (!selectedGroup) {
      setMessage("Selecciona un grupo antes de guardar.");
      setIsSaving(false);
      return;
    }

    const draft = {
      groupId: selectedGroupId,
      dayOfWeek: Number(dayOfWeek),
      startTime,
      endTime,
      location,
      effectiveFrom,
      effectiveUntil: null,
    };

    if (isDemo) {
      setSchedules((current) => [
        ...current,
        {
          id: `demo-schedule-${Date.now()}`,
          ...draft,
          groupName: selectedGroup.name,
          category: selectedGroup.category,
          isActive: true,
        },
      ]);
      setMessage("Horario agregado a la vista demo. Conecta una academia para persistirlo en Neon.");
      setIsSaving(false);
      return;
    }

    try {
      const response = await fetch("/api/schedules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ academyId, ...draft }),
      });
      const data = (await response.json()) as { schedule?: Schedule; error?: string };
      if (!response.ok || !data.schedule) throw new Error(data.error ?? "No se pudo guardar el horario.");
      setSchedules((current) => [...current, data.schedule as Schedule]);
      setMessage("Horario guardado. Genera las próximas sesiones para verlo en el calendario.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el horario.");
    } finally {
      setIsSaving(false);
    }
  };

  const generateCalendar = async () => {
    if (!academyId) {
      setMessage("La vista demo no persiste sesiones. Conecta una academia para generarlas en Neon.");
      return;
    }
    setIsGenerating(true);
    setMessage(null);
    try {
      const response = await fetch("/api/schedules/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ academyId, from: dateAfter(0), to: dateAfter(42) }),
      });
      const data = (await response.json()) as { created?: number; error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudieron generar las sesiones.");
      setMessage(`Calendario actualizado: ${data.created ?? 0} sesiones nuevas.`);
      await loadData();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron generar las sesiones.");
    } finally {
      setIsGenerating(false);
    }
  };

  const deactivateSchedule = async (schedule: Schedule) => {
    if (!window.confirm(`¿Desactivar el horario de ${schedule.groupName} los ${dayLabel(schedule.dayOfWeek)}?`)) return;

    if (isDemo) {
      setSchedules((current) => current.filter((item) => item.id !== schedule.id));
      setMessage("Horario retirado de la vista demo.");
      return;
    }

    const response = await fetch("/api/schedules", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ academyId, id: schedule.id }),
    });
    if (response.ok) {
      setSchedules((current) => current.filter((item) => item.id !== schedule.id));
      setMessage("Horario desactivado.");
    } else {
      setMessage("No se pudo desactivar el horario.");
    }
  };

  const saveException = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isDemo) {
      setMessage("Las excepciones se guardan cuando existe una academia conectada.");
      return;
    }
    if (!exceptionScheduleId) {
      setMessage("Selecciona un horario para crear la excepción.");
      return;
    }
    try {
      const response = await fetch("/api/schedules/exceptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ academyId, scheduleId: exceptionScheduleId, exceptionDate, type: exceptionType, replacementDate: exceptionType === "rescheduled" ? replacementDate : null, reason: exceptionReason || null }),
      });
      const data = (await response.json()) as { exception?: ScheduleException; error?: string };
      if (!response.ok || !data.exception) throw new Error(data.error ?? "No se pudo guardar la excepción.");
      setExceptions((current) => [...current.filter((item) => !(item.scheduleId === data.exception!.scheduleId && item.exceptionDate === data.exception!.exceptionDate)), data.exception!]);
      setMessage(exceptionType === "cancelled" ? "Feriado o cancelación guardada." : "Reprogramación guardada. Genera nuevamente las sesiones.");
      setExceptionReason("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar la excepción.");
    }
  };

  const deleteException = async (exception: ScheduleException) => {
    if (!academyId || !window.confirm("¿Eliminar esta excepción?")) return;
    const response = await fetch("/api/schedules/exceptions", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ academyId, id: exception.id }) });
    if (!response.ok) {
      setMessage("No se pudo eliminar la excepción.");
      return;
    }
    setExceptions((current) => current.filter((item) => item.id !== exception.id));
    setMessage("Excepción eliminada.");
  };

  return (
    <div className="space-y-6">
      {isDemo ? (
        <div className="rounded-xl border border-amber/20 bg-amber/5 px-4 py-3 text-xs leading-5 text-amber">
          Estás viendo una configuración demo. Las APIs ya están preparadas para persistir por academia cuando exista la sesión autenticada.
        </div>
      ) : null}

      {message ? (
        <div className="flex items-start gap-2 rounded-xl border border-blue/20 bg-blue/5 px-4 py-3 text-xs leading-5 text-blue">
          <Check size={15} className="mt-0.5 shrink-0" />
          {message}
        </div>
      ) : null}

      <GroupManager academyId={academyId} groups={groups} onGroupsChange={(nextGroups) => { setGroups(nextGroups); setSelectedGroupId((current) => current || nextGroups[0]?.id || ""); }} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" id="calendar">
        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-lime/10 text-lime"><Plus size={17} /></span>
            <div>
              <h2 className="text-base font-semibold text-ink">Agregar horario semanal</h2>
              <p className="mt-1 text-sm leading-5 text-muted">Define cuándo entrena cada grupo.</p>
            </div>
          </div>

          <form onSubmit={saveSchedule} className="mt-6 space-y-4">
            <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Grupo</span><select value={selectedGroupId} onChange={(event) => setSelectedGroupId(event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required><option value="">Selecciona un grupo</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.category}</option>)}</select></label>
            <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Día</span><select value={dayOfWeek} onChange={(event) => setDayOfWeek(event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50">{days.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-3"><label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Inicio</span><input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required /></label><label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Fin</span><input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required /></label></div>
            <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Cancha o ubicación</span><input value={location} onChange={(event) => setLocation(event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" placeholder="Cancha 2" required /></label>
            <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Vigente desde</span><input type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required /></label>
            <button type="submit" disabled={isSaving || isLoading} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-lime px-3.5 text-xs font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60"><Plus size={14} />{isSaving ? "Guardando…" : "Guardar horario"}</button>
          </form>
        </section>

        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-blue/10 text-blue"><CalendarDays size={17} /></span><div><h2 className="text-base font-semibold text-ink">Reglas semanales</h2><p className="mt-1 text-sm leading-5 text-muted">El calendario se genera a partir de estas reglas.</p></div></div>
            <button type="button" onClick={generateCalendar} disabled={isGenerating || isLoading} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-blue/25 bg-blue/5 px-3 text-xs font-semibold text-blue hover:bg-blue/10 disabled:cursor-wait disabled:opacity-60"><RefreshCw size={14} className={isGenerating ? "animate-spin" : ""} />{isGenerating ? "Generando…" : "Generar 6 semanas"}</button>
          </div>

          {isLoading ? <p className="mt-8 text-center text-sm text-muted">Cargando horarios…</p> : Object.keys(groupedSchedules).length ? <div className="mt-6 space-y-4">{Object.entries(groupedSchedules).map(([groupName, groupSchedules]) => <div key={groupName} className="rounded-xl border border-line bg-surface-soft p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold text-ink">{groupName}</p><p className="mt-0.5 text-xs text-subtle">{groupSchedules[0]?.category}</p></div><span className="rounded-md bg-lime/10 px-2 py-1 text-[10px] font-medium text-lime">{groupSchedules.length} {groupSchedules.length === 1 ? "turno" : "turnos"}</span></div><div className="mt-3 space-y-2">{groupSchedules.map((schedule) => <div key={schedule.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2.5"><span className="w-20 text-xs font-medium text-ink">{dayLabel(schedule.dayOfWeek)}</span><span className="inline-flex items-center gap-1.5 text-xs text-muted"><Clock3 size={13} className="text-blue" />{schedule.startTime.slice(0, 5)} — {schedule.endTime.slice(0, 5)}</span><span className="inline-flex items-center gap-1.5 text-xs text-muted"><MapPin size={13} className="text-subtle" />{schedule.location}</span><button type="button" onClick={() => deactivateSchedule(schedule)} aria-label={`Desactivar horario de ${schedule.groupName}`} className="ml-auto rounded-md p-1.5 text-subtle hover:bg-red/10 hover:text-red"><Trash2 size={14} /></button></div>)}</div></div>)}</div> : <div className="mt-8 rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">No hay horarios configurados para esta academia.</div>}
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4"><div><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Próximas sesiones</p><h2 className="mt-2 text-lg font-semibold text-ink">Calendario generado</h2><p className="mt-1 text-sm text-muted">Estas son las sesiones que usarán el pase de asistencia y el portal familiar.</p></div><span className="hidden items-center gap-1.5 rounded-md bg-blue/10 px-2 py-1 text-[10px] text-blue sm:inline-flex"><CalendarDays size={12} />Próximas 6 semanas</span></div>
        {sessions.length ? <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{sessions.slice(0, 12).map((session) => <article key={session.id} className={`rounded-xl border p-4 ${session.status === "cancelled" ? "border-red/20 bg-red/5" : "border-line bg-surface-soft"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-ink">{session.groupName}</p><p className="mt-1 text-xs capitalize text-muted">{formatDate(session.sessionDate, timezone)}</p></div><div className="flex flex-wrap justify-end gap-2"><span className={`rounded-md px-2 py-1 font-mono text-[10px] ${session.status === "cancelled" ? "bg-red/10 text-red" : "bg-blue/10 text-blue"}`}>{sessionStatusLabel(session.status)}</span><span className="rounded-md bg-surface-raised px-2 py-1 font-mono text-[10px] text-muted">{session.startTime.slice(0, 5)}</span></div></div><div className="mt-4 flex items-center gap-3 text-xs text-subtle"><span className="inline-flex items-center gap-1.5"><Clock3 size={13} aria-hidden="true" />{session.endTime.slice(0, 5)}</span><span className="inline-flex items-center gap-1.5"><MapPin size={13} aria-hidden="true" />{session.location}</span></div>{session.status === "cancelled" ? <p className="mt-4 text-xs leading-5 text-red">Asistencia no disponible: esta sesión fue cancelada.</p> : <a href={academyId ? `/attendance?academyId=${academyId}` : "/attendance"} className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue hover:text-ink">Abrir asistencia <ChevronRight size={13} aria-hidden="true" /></a>}</article>)}</div> : <div className="mt-5 rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">Genera sesiones desde las reglas semanales para llenar el calendario.</div>}
      </section>

      <section className="rounded-2xl border border-amber/20 bg-amber/5 p-5 sm:p-6">
        <div className="flex items-start gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-amber/10 text-amber"><AlertTriangle size={17} /></span><div><h2 className="text-base font-semibold text-ink">Feriados y reprogramaciones</h2><p className="mt-1 text-sm leading-5 text-muted">Una excepción evita duplicar o generar sesiones en fechas especiales.</p></div></div>
        <form onSubmit={saveException} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><select value={exceptionScheduleId} onChange={(event) => setExceptionScheduleId(event.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none" required><option value="">Horario</option>{schedules.map((schedule) => <option key={schedule.id} value={schedule.id}>{schedule.groupName} · {dayLabel(schedule.dayOfWeek)}</option>)}</select><input type="date" value={exceptionDate} onChange={(event) => setExceptionDate(event.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none" required /><select value={exceptionType} onChange={(event) => setExceptionType(event.target.value as "cancelled" | "rescheduled")} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none"><option value="cancelled">Cancelar / feriado</option><option value="rescheduled">Reprogramar</option></select>{exceptionType === "rescheduled" ? <input type="date" value={replacementDate} onChange={(event) => setReplacementDate(event.target.value)} className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none" required /> : <input value={exceptionReason} onChange={(event) => setExceptionReason(event.target.value)} placeholder="Motivo (opcional)" className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none" />}{exceptionType === "rescheduled" ? <input value={exceptionReason} onChange={(event) => setExceptionReason(event.target.value)} placeholder="Motivo (opcional)" className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none" /> : null}<button type="submit" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-amber px-3 text-xs font-semibold text-background"><Plus size={14} />Guardar excepción</button></form>
        {exceptions.length ? <div className="mt-5 grid gap-2 sm:grid-cols-2">{exceptions.map((exception) => <div key={exception.id} className="flex items-center gap-3 rounded-xl border border-amber/20 bg-surface px-3 py-3"><div className="min-w-0 flex-1"><p className="text-xs font-medium text-ink">{exception.type === "cancelled" ? "Cancelada" : `Reprogramada al ${exception.replacementDate}`}</p><p className="mt-1 text-[11px] text-muted">{exception.exceptionDate} · {schedules.find((schedule) => schedule.id === exception.scheduleId)?.groupName ?? "Horario"}{exception.reason ? ` · ${exception.reason}` : ""}</p></div><button type="button" onClick={() => void deleteException(exception)} aria-label="Eliminar excepción" className="rounded-md p-1.5 text-subtle hover:bg-red/10 hover:text-red"><Trash2 size={14} /></button></div>)}</div> : <p className="mt-5 text-xs text-muted">No hay excepciones en el rango cargado.</p>}
      </section>
    </div>
  );
}
