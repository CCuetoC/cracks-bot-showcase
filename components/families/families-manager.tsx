"use client";

import { ArrowDownToLine, ChevronDown, Copy, LoaderCircle, MessageCircle, Search, UserPlus, UsersRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DebtTable } from "@/components/dashboard/debt-table";
import { filterGroupedGuardians, groupFamilyGuardians } from "@/components/families/family-management-view";
import type { DebtRow, FamilyRow } from "@/lib/academy/queries";
import { invitationStatusLabel } from "@/lib/ui/copy";

type Group = { id: string; name: string; category: string; monthlyFee: string; isActive?: boolean };
type Invitation = { id: string; role: string; athleteId: string | null; status: string; expiresAt: string; deepLink?: string | null };

function money(value: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", maximumFractionDigits: 2 }).format(value);
}

export function FamiliesManager({ academyId, initialFamilies, initialDebts }: { academyId: string; initialFamilies: FamilyRow[]; initialDebts: DebtRow[] }) {
  const [families, setFamilies] = useState(initialFamilies);
  const [debts] = useState(initialDebts);
  const [groups, setGroups] = useState<Group[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "active" | "paused" | "ended">("all");
  const [expandedAthleteId, setExpandedAthleteId] = useState<string | null>(null);
  const [guardiansOpen, setGuardiansOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reenroll, setReenroll] = useState<{ athleteId: string; groupId: string; monthlyFee: string } | null>(null);
  const [form, setForm] = useState({ firstName: "", lastName: "", birthDate: "", documentNumber: "", jerseyNumber: "", groupId: "", monthlyFee: "" });
  const [invite, setInvite] = useState({ athleteId: "", role: "guardian" });
  const [saving, setSaving] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastLink, setLastLink] = useState<string | null>(null);

  const refreshFamilies = async () => {
    const response = await fetch(`/api/academy/families?academyId=${academyId}`);
    const data = (await response.json()) as { families?: FamilyRow[]; error?: string };
    if (!response.ok || !data.families) throw new Error(data.error ?? "No se pudo actualizar la lista.");
    setFamilies(data.families);
  };

  useEffect(() => {
    void Promise.all([
      fetch(`/api/groups?academyId=${academyId}`).then((response) => response.json()) as Promise<{ groups?: Group[] }>,
      fetch(`/api/academy/invitations?academyId=${academyId}`).then((response) => response.json()) as Promise<{ invitations?: Invitation[] }>,
    ]).then(([groupData, invitationData]) => {
      setGroups(groupData.groups ?? []);
      setInvitations(invitationData.invitations ?? []);
    }).catch(() => setError("No se pudieron cargar grupos e invitaciones. Intenta nuevamente."));
  }, [academyId]);

  const filteredFamilies = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return families.filter((family) => {
      const hasActive = family.enrollments.some((enrollment) => enrollment.status === "active");
      const hasPaused = family.enrollments.some((enrollment) => enrollment.status === "paused");
      const inView = view === "all" || (view === "active" && family.isActive && hasActive) || (view === "paused" && family.isActive && hasPaused) || (view === "ended" && !family.isActive);
      const matches = !normalized || [family.athlete, ...family.enrollments.map((enrollment) => enrollment.groupName), ...family.guardians.map((guardian) => guardian.name)].join(" ").toLowerCase().includes(normalized);
      return inView && matches;
    });
  }, [families, query, view]);

  const groupedGuardians = useMemo(() => groupFamilyGuardians(families), [families]);
  const filteredGuardians = useMemo(() => filterGroupedGuardians(groupedGuardians, query), [groupedGuardians, query]);

  const runMutation = async (key: string, endpoint: string, body: Record<string, string>, success: string) => {
    setBusyAction(key); setError(null); setMessage(null);
    try {
      const response = await fetch(endpoint, { method: endpoint.includes("enrollments") ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo completar la acción.");
      await refreshFamilies();
      setMessage(success);
      setReenroll(null);
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : "No se pudo completar la acción.");
    } finally { setBusyAction(null); }
  };

  const createAthlete = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true); setError(null); setMessage(null);
    try {
      const response = await fetch("/api/academy/athletes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ academyId, ...form, birthDate: form.birthDate || null, documentNumber: form.documentNumber || null, jerseyNumber: form.jerseyNumber ? Number(form.jerseyNumber) : null, monthlyFee: form.monthlyFee ? Number(form.monthlyFee) : undefined }) });
      const data = (await response.json()) as { athlete?: { id: string; firstName: string; lastName: string }; error?: string };
      if (!response.ok || !data.athlete) throw new Error(data.error ?? "No se pudo registrar el atleta.");
      await refreshFamilies();
      setForm({ firstName: "", lastName: "", birthDate: "", documentNumber: "", jerseyNumber: "", groupId: "", monthlyFee: "" });
      setMessage("Atleta registrado y matrícula activa. Se generó el cargo del periodo actual.");
    } catch (createError) { setError(createError instanceof Error ? createError.message : "No se pudo registrar el atleta."); }
    finally { setSaving(false); }
  };

  const createInvitation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!invite.athleteId) { setError("Selecciona un atleta antes de generar la invitación."); return; }
    setInviting(true); setError(null); setMessage(null); setLastLink(null);
    try {
      const response = await fetch("/api/academy/invitations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ academyId, role: invite.role, athleteId: invite.athleteId, email: null }) });
      const data = (await response.json()) as { invitation?: Invitation; deepLink?: string; error?: string };
      if (!response.ok || !data.invitation) throw new Error(data.error ?? "No se pudo generar la invitación.");
      setInvitations((current) => [data.invitation!, ...current]);
      setLastLink(data.deepLink ?? null);
      setMessage("Invitación lista. Comparte este enlace por WhatsApp o Telegram.");
    } catch (inviteError) { setError(inviteError instanceof Error ? inviteError.message : "No se pudo generar la invitación."); }
    finally { setInviting(false); }
  };

  const copyLink = async () => {
    if (!lastLink) return;
    await navigator.clipboard.writeText(lastLink);
    setMessage("Enlace copiado.");
  };

  const exportCsv = () => {
    const rows = [["Atleta", "Grupo", "Apoderados", "Matrícula", "Saldo"], ...filteredFamilies.map((family) => [family.athlete, family.enrollments.map((enrollment) => enrollment.groupName).join("; ") || "Sin grupo", family.guardians.filter((guardian) => guardian.isActive).map((guardian) => guardian.name).join("; "), family.enrollments.map((enrollment) => enrollment.status).join("; ") || "Sin matrícula", money(family.balance)])];
    const csv = rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "familias-y-saldos.csv"; anchor.click(); URL.revokeObjectURL(url);
  };

  const guardianCount = new Set(families.flatMap((family) => family.guardians.filter((guardian) => guardian.isActive).map((guardian) => guardian.guardianProfileId))).size;
  const paidCount = families.filter((family) => family.balance <= 0).length;
  const debtTotal = debts.reduce((total, row) => total + row.balance, 0);

  return (
    <div className="space-y-7">
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="font-mono text-[11px] uppercase tracking-[0.18em] text-amber">Caja y seguimiento</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">Familias y atletas</h2><p className="mt-2 max-w-xl text-sm leading-6 text-muted">Registra atletas, vincula apoderados y revisa cuánto falta cobrar.</p></div><button type="button" onClick={exportCsv} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-3.5 text-xs font-semibold text-ink hover:border-lime/40"><ArrowDownToLine size={15} className="text-lime" />Exportar CSV</button></section>
      <section className="grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-line bg-surface p-5"><p className="text-xs text-subtle">Familias vinculadas</p><p className="mt-3 text-2xl font-semibold text-ink">{guardianCount}</p><p className="mt-1 text-xs text-muted">{families.length} atletas registrados</p></div><div className="rounded-2xl border border-line bg-surface p-5"><p className="text-xs text-subtle">Al día</p><p className="mt-3 text-2xl font-semibold text-ink">{paidCount}</p><p className="mt-1 text-xs text-lime">de {families.length} atletas</p></div><div className="rounded-2xl border border-line bg-surface p-5"><p className="text-xs text-subtle">Por cobrar</p><p className="mt-3 text-2xl font-semibold text-ink">{money(debtTotal)}</p><p className="mt-1 text-xs text-amber">{debts.length} cargos pendientes</p></div></section>
      {error ? <p className="rounded-xl border border-red/20 bg-red/5 px-4 py-3 text-xs leading-5 text-red" role="alert">{error}</p> : null}
      {message ? <p className="rounded-xl border border-lime/20 bg-lime/5 px-4 py-3 text-xs leading-5 text-lime" role="status" aria-live="polite">{message}</p> : null}
      <section id="athletes" className="rounded-2xl border border-line bg-surface p-5 sm:p-6"><div className="flex items-start gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-lime/10 text-lime"><UserPlus size={17} aria-hidden="true" /></span><div><h2 className="text-base font-semibold text-ink">Registrar atleta</h2><p className="mt-1 text-sm leading-5 text-muted">La matrícula usa la tarifa real del grupo y crea el cargo del periodo actual.</p></div></div><form onSubmit={createAthlete} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs font-medium text-muted">Nombres<input required name="firstName" autoComplete="given-name" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30" /></label><label className="text-xs font-medium text-muted">Apellidos<input required name="lastName" autoComplete="family-name" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30" /></label><label className="text-xs font-medium text-muted">Fecha de nacimiento<input type="date" name="birthDate" value={form.birthDate} onChange={(event) => setForm({ ...form, birthDate: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30" /></label><label className="text-xs font-medium text-muted">Documento (opcional)<input name="documentNumber" value={form.documentNumber} onChange={(event) => setForm({ ...form, documentNumber: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30" /></label><label className="text-xs font-medium text-muted">Grupo<select required name="groupId" value={form.groupId} onChange={(event) => { const group = groups.find((item) => item.id === event.target.value); setForm({ ...form, groupId: event.target.value, monthlyFee: group?.monthlyFee ?? form.monthlyFee }); }} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30"><option value="">Selecciona un grupo</option>{groups.filter((group) => group.isActive !== false).map((group) => <option key={group.id} value={group.id}>{group.name} · {group.category}</option>)}</select></label><label className="text-xs font-medium text-muted">Tarifa mensual<input required name="monthlyFee" type="number" min="0.01" step="0.01" value={form.monthlyFee} onChange={(event) => setForm({ ...form, monthlyFee: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30" /></label><label className="text-xs font-medium text-muted">Número de camiseta (opcional)<input name="jerseyNumber" type="number" min="0" max="999" value={form.jerseyNumber} onChange={(event) => setForm({ ...form, jerseyNumber: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30" /></label><div className="flex items-end"><button type="submit" disabled={saving || groups.length === 0} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-lime px-3 text-xs font-semibold text-background disabled:cursor-not-allowed disabled:opacity-50">{saving ? <LoaderCircle size={14} className="animate-spin" /> : <UserPlus size={14} />}Registrar atleta</button></div></form>{groups.length === 0 ? <p className="mt-3 text-xs text-amber">Crea un grupo en Horarios antes de registrar atletas.</p> : null}</section>
      <section id="invitations" className="rounded-2xl border border-blue/20 bg-blue/5 p-5 sm:p-6"><div className="flex items-start gap-3"><MessageCircle size={18} className="mt-0.5 text-blue" aria-hidden="true" /><div><h2 className="text-base font-semibold text-ink">Invitaciones de Telegram</h2><p className="mt-1 text-sm leading-5 text-muted">Selecciona un atleta y genera un enlace seguro para su apoderado o para un atleta adulto.</p></div></div><form onSubmit={createInvitation} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"><label className="block flex-1 text-xs font-medium text-muted">Atleta<select required value={invite.athleteId} onChange={(event) => setInvite({ ...invite, athleteId: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-blue/30"><option value="">Selecciona un atleta</option>{families.filter((family) => family.isActive).map((family) => <option key={family.athleteId} value={family.athleteId}>{family.athlete}</option>)}</select></label><label className="block text-xs font-medium text-muted">Perfil<select value={invite.role} onChange={(event) => setInvite({ ...invite, role: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-blue/30"><option value="guardian">Apoderado</option><option value="athlete">Atleta adulto</option></select></label><button type="submit" disabled={inviting || families.every((family) => !family.isActive)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue px-3 text-xs font-semibold text-background disabled:opacity-50">{inviting ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <MessageCircle size={14} aria-hidden="true" />}Generar enlace</button></form>{lastLink ? <div className="mt-4 flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 sm:flex-row sm:items-center"><code className="min-w-0 flex-1 break-all text-[11px] leading-5 text-ink">{lastLink}</code><button type="button" onClick={() => void copyLink()} className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-blue/30 px-3 text-xs font-semibold text-blue"><Copy size={13} aria-hidden="true" />Copiar enlace</button></div> : null}<p className="mt-3 text-xs leading-5 text-muted">Puedes generar otra invitación para cada hijo. Cada enlace se abre dentro de Telegram.</p>{invitations.length ? <div className="mt-4 space-y-2">{invitations.slice(0, 5).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs"><span className="text-ink">{item.role === "guardian" ? "Apoderado" : "Atleta adulto"}</span><span className="text-muted">{invitationStatusLabel(item.status)} · vence {new Date(item.expiresAt).toLocaleDateString("es-PE")}</span></div>)}</div> : null}</section>
      <section className="rounded-2xl border border-line bg-surface px-4 py-3 sm:px-5">
        <label className="flex h-11 max-w-md items-center gap-2 rounded-lg border border-line bg-surface-soft px-3 text-sm text-muted">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Buscar atleta, grupo o apoderado</span>
          <input type="search" name="familySearch" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar atleta, grupo o apoderado…" className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-lime/50" />
        </label>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted"><UsersRound size={15} className="text-blue" aria-hidden="true" />{guardianCount} familias vinculadas · {filteredFamilies.length} atletas · {filteredGuardians.length} apoderados</p>
      </section>
      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-4 py-4 sm:px-5">
          <h2 className="text-base font-semibold text-ink">Atletas</h2>
          <p className="mt-1 text-sm text-muted">Cada fila resume matrículas y saldo. Gestiona un atleta para ver su historial y acciones.</p>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar atletas">
            {([ ["all", "Todos"], ["active", "Activos"], ["paused", "Con pausa"], ["ended", "Dados de baja"] ] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={`min-h-11 rounded-lg border px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/50 ${view === key ? "border-lime/30 bg-lime/10 text-lime" : "border-line bg-surface-soft text-muted hover:text-ink"}`}>{label}</button>)}
          </div>
        </div>
        <div className="divide-y divide-line/80">
          {filteredFamilies.map((family) => {
            const activeEnrollments = family.enrollments.filter((enrollment) => enrollment.status === "active");
            const pausedEnrollments = family.enrollments.filter((enrollment) => enrollment.status === "paused");
            const openEnrollments = [...activeEnrollments, ...pausedEnrollments];
            const isExpanded = expandedAthleteId === family.athleteId;
            const statusLabel = !family.isActive ? "Dado de baja" : activeEnrollments.length ? "En actividad" : pausedEnrollments.length ? "Matrícula pausada" : "Sin matrícula";
            const statusClass = !family.isActive ? "bg-red/10 text-red" : activeEnrollments.length ? "bg-lime/10 text-lime" : pausedEnrollments.length ? "bg-amber/10 text-amber" : "bg-surface-raised text-muted";
            const detailsId = `athlete-details-${family.athleteId}`;

            return <article key={family.athleteId} className="px-4 py-3 sm:px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium text-ink">{family.athlete}</p><span className={`rounded-md px-2 py-1 text-[10px] font-medium ${statusClass}`}>{statusLabel}</span></div>
                  <p className="mt-1 break-words text-xs leading-5 text-muted">{openEnrollments.length ? <>{activeEnrollments.length ? `${activeEnrollments.length} activa${activeEnrollments.length === 1 ? "" : "s"}` : ""}{activeEnrollments.length && pausedEnrollments.length ? " · " : ""}{pausedEnrollments.length ? `${pausedEnrollments.length} pausada${pausedEnrollments.length === 1 ? "" : "s"}` : ""} · {openEnrollments.map((enrollment) => enrollment.groupName).join(", ")}</> : "Sin matrícula abierta"}</p>
                  <p className="mt-1 text-xs text-muted">Saldo: {family.balance <= 0 ? "Al día" : money(family.balance)}</p>
                </div>
                <button type="button" aria-expanded={isExpanded} aria-controls={detailsId} onClick={() => setExpandedAthleteId(isExpanded ? null : family.athleteId)} className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-line-strong px-3 text-xs font-semibold text-ink hover:border-lime/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/50 sm:w-auto">
                  {isExpanded ? "Cerrar" : "Gestionar"}<ChevronDown size={15} aria-hidden="true" className={`transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                </button>
              </div>

              <div id={detailsId} hidden={!isExpanded} className="mt-4 space-y-4 border-t border-line pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div><h3 className="text-sm font-semibold text-ink">Ficha de {family.athlete}</h3><p className="mt-1 text-xs text-muted">Saldo histórico: {family.balance <= 0 ? "Al día" : money(family.balance)}</p></div>
                  {family.isActive ? <button type="button" disabled={busyAction === `end:${family.athleteId}`} onClick={() => { if (window.confirm(`Dar de baja a ${family.athlete} cerrará todas sus matrículas activas o pausadas. Se conservarán su perfil, vínculos familiares, asistencias, cargos, pagos y comprobantes. Si regresa, se creará una matrícula nueva. ¿Continuar?`)) void runMutation(`end:${family.athleteId}`, "/api/academy/athletes", { action: "end", academyId, athleteId: family.athleteId }, "Atleta dado de baja; el historial se conservó."); }} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-red/25 px-3 text-xs font-medium text-red hover:bg-red/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red/50 disabled:opacity-50">{busyAction === `end:${family.athleteId}` ? "Guardando…" : "Dar de baja"}</button> : <button type="button" onClick={() => setReenroll({ athleteId: family.athleteId, groupId: "", monthlyFee: "" })} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-lime/25 px-3 text-xs font-medium text-lime hover:bg-lime/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/50">Nuevo ciclo</button>}
                </div>

                {reenroll?.athleteId === family.athleteId ? <form onSubmit={(event) => { event.preventDefault(); if (!reenroll.groupId) { setError("Selecciona un grupo para crear la nueva matrícula."); return; } if (window.confirm(`Crear una nueva matrícula para ${family.athlete} con el grupo y la tarifa seleccionados? El historial anterior no cambia.`)) void runMutation(`reenroll:${family.athleteId}`, "/api/academy/athletes", { action: "reenroll", academyId, athleteId: family.athleteId, groupId: reenroll.groupId, ...(reenroll.monthlyFee ? { monthlyFee: reenroll.monthlyFee } : {}) }, "Nuevo ciclo de matrícula creado."); }} className="grid gap-3 rounded-xl border border-lime/20 bg-lime/5 p-3 sm:grid-cols-[1fr_1fr_auto]"><label className="text-xs font-medium text-muted">Nuevo grupo<select required value={reenroll.groupId} onChange={(event) => { const group = groups.find((item) => item.id === event.target.value); setReenroll({ ...reenroll, groupId: event.target.value, monthlyFee: group?.monthlyFee ?? "" }); }} className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink"><option value="">Selecciona un grupo</option>{groups.filter((group) => group.isActive !== false).map((group) => <option key={group.id} value={group.id}>{group.name} · {group.category}</option>)}</select></label><label className="text-xs font-medium text-muted">Tarifa mensual<input required type="number" min="0.01" step="0.01" value={reenroll.monthlyFee} onChange={(event) => setReenroll({ ...reenroll, monthlyFee: event.target.value })} className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink" /></label><div className="flex items-end gap-2"><button type="submit" disabled={busyAction === `reenroll:${family.athleteId}`} className="min-h-11 flex-1 rounded-lg bg-lime px-3 text-xs font-semibold text-background disabled:opacity-50">Crear matrícula</button><button type="button" onClick={() => setReenroll(null)} className="min-h-11 rounded-lg border border-line px-3 text-xs text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/50">Cancelar</button></div></form> : null}

                <div className="space-y-2">
                  <h4 className="text-xs font-medium text-muted">Historial de matrículas</h4>
                  {family.enrollments.length ? family.enrollments.map((enrollment) => <div key={enrollment.id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface-soft p-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="text-xs font-medium text-ink">{enrollment.groupName} <span className="font-normal text-muted">· {money(Number(enrollment.monthlyFee))}/mes</span></p><p className="mt-1 text-[11px] text-muted">{enrollment.status === "active" ? "Activa" : enrollment.status === "paused" ? `Pausada${enrollment.pausedAt ? ` desde ${new Date(enrollment.pausedAt).toLocaleDateString("es-PE", { timeZone: "America/Lima" })}` : ""}` : `Cerrada${enrollment.endedAt ? ` el ${enrollment.endedAt}` : ""}`} · inicio {enrollment.enrolledAt}</p></div>{family.isActive && enrollment.status !== "ended" ? <button type="button" disabled={busyAction === `enrollment:${enrollment.id}`} onClick={() => { const nextAction = enrollment.status === "active" ? "pause" : "reactivate"; const message = nextAction === "pause" ? `Pausar la matrícula de ${family.athlete} en ${enrollment.groupName}? No recibirá clases ni cargos nuevos por esta matrícula. Los saldos existentes siguen consultables y pagables.` : `Reactivar la matrícula de ${family.athlete} en ${enrollment.groupName}? Volverá a aparecer en las sesiones y los próximos cargos.`; if (window.confirm(message)) void runMutation(`enrollment:${enrollment.id}`, "/api/academy/enrollments", { action: nextAction, academyId, enrollmentId: enrollment.id }, nextAction === "pause" ? "Matrícula pausada." : "Matrícula reactivada."); }} className="min-h-11 rounded-lg border border-line-strong px-3 text-xs font-medium text-ink hover:border-lime/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/50 disabled:opacity-50">{busyAction === `enrollment:${enrollment.id}` ? "Guardando…" : enrollment.status === "active" ? "Pausar matrícula" : "Reactivar matrícula"}</button> : null}</div>) : <p className="rounded-lg border border-dashed border-line px-3 py-3 text-xs text-muted">Sin matrícula registrada. Un nuevo ciclo no reemplaza los anteriores.</p>}
                </div>
              </div>
            </article>;
          })}
          {filteredFamilies.length === 0 ? <div className="px-5 py-10 text-center text-sm text-muted">{query ? `No encontramos coincidencias para “${query}”.` : view === "paused" ? "No hay matrículas pausadas." : view === "ended" ? "No hay atletas dados de baja." : "Aún no hay atletas registrados. Crea el primer grupo y registra un atleta para comenzar."}</div> : null}
        </div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <h2 className="sr-only">Gestión de apoderados</h2>
        <button type="button" aria-expanded={guardiansOpen} aria-controls="guardians-panel" onClick={() => setGuardiansOpen((open) => !open)} className="flex min-h-16 w-full items-center justify-between gap-4 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lime/50 sm:px-5">
          <span className="min-w-0"><span className="block text-base font-semibold text-ink">Apoderados</span><span className="mt-1 block text-sm leading-5 text-muted">El acceso se administra una vez por persona; desvincular sigue siendo por hijo.</span><span className="mt-1 block text-xs text-subtle">{filteredGuardians.length} de {groupedGuardians.length} apoderados</span></span>
          <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-muted transition-transform ${guardiansOpen ? "rotate-180" : ""}`} />
        </button>
        <div id="guardians-panel" hidden={!guardiansOpen} className="border-t border-line divide-y divide-line/80">
          {filteredGuardians.map((guardian) => {
            const activeChildren = guardian.children.filter((child) => child.isActive);
            const historicalChildren = guardian.children.filter((child) => !child.isActive);
            const canManageAccess = activeChildren.length > 0 && (guardian.membershipStatus === "active" || guardian.membershipStatus === "suspended");
            const membershipLabel = guardian.membershipStatus === "active" ? "Acceso activo" : guardian.membershipStatus === "suspended" ? "Acceso suspendido" : guardian.membershipStatus === "revoked" ? "Acceso revocado" : "Invitación pendiente";
            const membershipClass = guardian.membershipStatus === "active" ? "bg-lime/10 text-lime" : guardian.membershipStatus === "suspended" ? "bg-amber/10 text-amber" : guardian.membershipStatus === "revoked" ? "bg-surface-raised text-muted" : "bg-blue/10 text-blue";

            return <article key={guardian.guardianProfileId} className="space-y-3 px-4 py-4 sm:px-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-medium text-ink">{guardian.name}</h3><span className={`rounded-md px-2 py-1 text-[10px] font-medium ${membershipClass}`}>{membershipLabel}</span></div><p className="mt-1 text-xs text-muted">{activeChildren.length} hijo{activeChildren.length === 1 ? "" : "s"} vinculado{activeChildren.length === 1 ? "" : "s"}</p></div>
                {canManageAccess ? <button type="button" disabled={busyAction === `guardian:${guardian.guardianProfileId}`} onClick={() => { const suspend = guardian.membershipStatus === "active"; const names = activeChildren.map((child) => child.athleteName).join(", "); if (window.confirm(`${suspend ? "Suspender" : "Reactivar"} el acceso de ${guardian.name} a Telegram y al portal para todos sus hijos vinculados en esta academia (${names}). Esta acción no cambia matrículas, cargos ni saldos. ¿Continuar?`)) void runMutation(`guardian:${guardian.guardianProfileId}`, "/api/academy/families", { action: suspend ? "suspend_guardian" : "reactivate_guardian", academyId, guardianProfileId: guardian.guardianProfileId }, suspend ? "Acceso familiar suspendido para todos sus hijos vinculados." : "Acceso familiar reactivado para todos sus hijos vinculados."); }} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line-strong px-3 text-xs font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/50 disabled:opacity-50">{busyAction === `guardian:${guardian.guardianProfileId}` ? "Guardando…" : guardian.membershipStatus === "active" ? "Suspender acceso" : "Reactivar acceso"}</button> : null}
              </div>
              <ul className="space-y-2" aria-label={`Hijos vinculados a ${guardian.name}`}>
                {activeChildren.map((child) => <li key={child.linkId} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-soft p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1"><p className="text-xs font-medium text-ink">{child.athleteName}</p><p className="mt-1 break-words text-[11px] leading-5 text-muted">{child.currentGroupNames.length ? `Grupos: ${child.currentGroupNames.join(" · ")}` : "Sin matrícula abierta"}{child.isPrimary ? " · Contacto principal" : ""}</p></div>
                  <button type="button" aria-label={`Desvincular a ${guardian.name} de ${child.athleteName}`} disabled={busyAction === `unlink:${child.linkId}`} onClick={() => { if (window.confirm(`Desvincular a ${guardian.name} solamente de ${child.athleteName}? Si este es su último hijo vinculado en esta academia, también se revocará su acceso a ella. Los demás vínculos no cambian.`)) void runMutation(`unlink:${child.linkId}`, "/api/academy/families", { action: "unlink", academyId, guardianProfileId: guardian.guardianProfileId, athleteId: child.athleteId }, "Vínculo familiar retirado."); }} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-red/25 px-3 text-xs text-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red/50 disabled:opacity-50 sm:w-auto">{busyAction === `unlink:${child.linkId}` ? "Guardando…" : `Desvincular de ${child.athleteName}`}</button>
                </li>)}
                {activeChildren.length === 0 ? <li className="rounded-lg border border-dashed border-line px-3 py-3 text-xs text-muted">Sin hijos vinculados activos.</li> : null}
              </ul>
              {historicalChildren.length ? <details className="rounded-lg border border-line bg-surface-soft px-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-xs text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime/50">Vínculos anteriores ({historicalChildren.length})</summary>
                <ul className="space-y-2 pb-3">{historicalChildren.map((child) => <li key={child.linkId} className="text-xs text-muted">{child.athleteName} · Desvinculado{child.unlinkedAt ? ` el ${new Date(child.unlinkedAt).toLocaleDateString("es-PE", { timeZone: "America/Lima" })}` : ""}</li>)}</ul>
              </details> : null}
            </article>;
          })}
          {filteredGuardians.length === 0 ? <div className="px-5 py-10 text-center text-sm text-muted">{query ? `No encontramos apoderados para “${query}”.` : "Aún no hay apoderados registrados."}</div> : null}
        </div>
      </section>
      <div id="charges"><DebtTable rows={debts} /></div>
      <section className="flex flex-col gap-4 rounded-2xl border border-blue/20 bg-blue/5 p-5 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue/10 text-blue"><MessageCircle size={17} aria-hidden="true" /></span><div><p className="text-sm font-medium text-ink">Seguimientos desde Telegram</p><p className="mt-1 text-xs leading-5 text-muted">Comparte invitaciones para que cada familia consulte clases, cuenta y comprobantes desde el bot.</p></div></div><span className="whitespace-nowrap rounded-md border border-line bg-surface px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-blue">Disponible</span></section>
    </div>
  );
}
