"use client";

import { Check, LoaderCircle, Pencil, Plus, Power, X } from "lucide-react";
import { useState } from "react";

type Group = {
  id: string;
  name: string;
  category: string;
  monthlyFee: string;
  coachUserId: string | null;
  isActive?: boolean;
};

const emptyForm = { name: "", category: "Formativo", monthlyFee: "", coachUserId: "" };

export function GroupManager({
  academyId,
  groups,
  onGroupsChange,
}: {
  academyId?: string | null;
  groups: Group[];
  onGroupsChange: (groups: Group[]) => void;
}) {
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!academyId) {
      setMessage("Conecta una academia para guardar grupos reales.");
      return;
    }
    setSaving(true);
    setMessage(null);
    const body = { academyId, name: form.name.trim(), category: form.category.trim(), monthlyFee: Number(form.monthlyFee), coachUserId: form.coachUserId.trim() || null };
    try {
      const response = await fetch("/api/groups", { method: editingId ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(editingId ? { ...body, id: editingId } : body) });
      const data = (await response.json()) as { group?: Group; error?: string };
      if (!response.ok || !data.group) throw new Error(data.error ?? "No se pudo guardar el grupo.");
      onGroupsChange(editingId ? groups.map((group) => group.id === editingId ? data.group! : group) : [...groups, data.group]);
      setForm(emptyForm);
      setEditingId(null);
      setMessage(editingId ? "Grupo actualizado." : "Grupo creado. Ya puedes asignarle horarios y atletas.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar el grupo.");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (group: Group) => {
    setEditingId(group.id);
    setForm({ name: group.name, category: group.category, monthlyFee: group.monthlyFee, coachUserId: group.coachUserId ?? "" });
    setMessage(null);
  };

  const toggle = async (group: Group) => {
    if (!academyId) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/groups", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ academyId, id: group.id, isActive: group.isActive === false }) });
      const data = (await response.json()) as { group?: Group; error?: string };
      if (!response.ok || !data.group) throw new Error(data.error ?? "No se pudo cambiar el estado del grupo.");
      onGroupsChange(groups.map((item) => item.id === group.id ? data.group! : item));
      setMessage(data.group.isActive === false ? "Grupo desactivado. Sus registros históricos se conservan." : "Grupo activado.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo cambiar el estado del grupo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="groups" aria-labelledby="groups-title" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Organización</p>
          <h2 id="groups-title" className="mt-2 text-base font-semibold text-ink">Grupos</h2>
          <p className="mt-1 text-sm leading-5 text-muted">Los grupos organizan atletas, horarios y mensualidades.</p>
        </div>
        <span className="rounded-md bg-blue/10 px-2 py-1 font-mono text-[10px] text-blue">{groups.filter((group) => group.isActive !== false).length} activos</span>
      </div>
      <form onSubmit={save} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_10rem_auto]">
        <label htmlFor="group-name" className="block text-xs font-medium text-muted">Nombre del grupo<input id="group-name" name="groupName" required maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:border-lime/50 focus-visible:ring-2 focus-visible:ring-lime/30" placeholder="Ej. Sub-12" /></label>
        <label htmlFor="group-category" className="block text-xs font-medium text-muted">Categoría<input id="group-category" name="groupCategory" required maxLength={80} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:border-lime/50 focus-visible:ring-2 focus-visible:ring-lime/30" placeholder="Ej. Formativo" /></label>
        <label htmlFor="group-fee" className="block text-xs font-medium text-muted">Tarifa mensual (PEN)<input id="group-fee" name="groupFee" required type="number" min="0" step="0.01" inputMode="decimal" value={form.monthlyFee} onChange={(event) => setForm({ ...form, monthlyFee: event.target.value })} className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:border-lime/50 focus-visible:ring-2 focus-visible:ring-lime/30" placeholder="0.00" /></label>
        <div className="flex items-end gap-2"><button type="submit" disabled={saving || !academyId} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-lime px-3 text-xs font-semibold text-background disabled:cursor-not-allowed disabled:opacity-50">{saving ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : editingId ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}{editingId ? "Guardar" : "Crear grupo"}</button>{editingId ? <button type="button" onClick={() => { setEditingId(null); setForm(emptyForm); }} className="inline-flex h-10 items-center justify-center rounded-lg border border-line px-3 text-xs text-muted hover:text-ink"><X size={14} aria-hidden="true" /><span className="sr-only">Cancelar edición</span></button> : null}</div>
      </form>
      {message ? <p className="mt-3 rounded-lg border border-blue/20 bg-blue/5 px-3 py-2 text-xs leading-5 text-blue" role="status" aria-live="polite">{message}</p> : null}
      <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {groups.map((group) => (
          <article key={group.id} className={`rounded-xl border px-3 py-3 ${group.isActive === false ? "border-line bg-surface-soft opacity-70" : "border-line bg-surface-soft"}`}>
            <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-medium text-ink">{group.name}</p><p className="mt-1 text-xs text-muted">{group.category} · S/ {Number(group.monthlyFee).toFixed(2)}</p></div><span className="text-[10px] text-subtle">{group.isActive === false ? "Inactivo" : "Activo"}</span></div>
            <div className="mt-3 flex items-center gap-1"><button type="button" onClick={() => startEdit(group)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] text-muted hover:bg-blue/10 hover:text-blue"><Pencil size={12} aria-hidden="true" />Editar</button><button type="button" onClick={() => void toggle(group)} disabled={!academyId || saving} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] text-muted hover:bg-lime/10 hover:text-lime disabled:opacity-50"><Power size={12} aria-hidden="true" />{group.isActive === false ? "Activar" : "Desactivar"}</button></div>
          </article>
        ))}
        {groups.length === 0 ? <p className="col-span-full rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">Crea tu primer grupo. No puedes generar sesiones hasta configurarlo.</p> : null}
      </div>
    </section>
  );
}
