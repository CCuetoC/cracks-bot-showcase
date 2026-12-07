"use client";

import { Bot, Check, Database, KeyRound, LoaderCircle, Save, Sparkles } from "lucide-react";
import { useState } from "react";

type SettingsValues = {
  academyId: string;
  displayName: string;
  legalName: string;
  timezone: string;
  contactEmail: string;
  contactPhone: string;
  defaultMonthlyFee: string;
  billingDay: string;
  yapeDisplayName: string;
  yapePhone: string;
  plinDisplayName: string;
  plinPhone: string;
};

type Integration = {
  label: string;
  key: string;
  configured: boolean;
  icon: "database" | "bot" | "sparkles";
};

function IntegrationIcon({ icon }: { icon: Integration["icon"] }) {
  if (icon === "database") return <Database size={16} className="text-blue" />;
  if (icon === "sparkles") return <Sparkles size={16} className="text-lime" />;
  return <Bot size={16} className="text-blue" />;
}

export function AcademySettingsForm({ initial, integrations }: { initial: SettingsValues; integrations: Integration[] }) {
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof SettingsValues, value: string) => setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/academy/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...values,
          defaultMonthlyFee: Number(values.defaultMonthlyFee),
          billingDay: Number(values.billingDay),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo guardar la configuración.");
      setMessage("Configuración actualizada.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la configuración.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-start gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-blue/10 text-blue"><Database size={17} /></span><div><h3 className="text-base font-semibold text-ink">Datos de la academia</h3><p className="mt-1 text-sm text-muted">Estos datos se usan en el portal, recibos y operación diaria.</p></div></div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-muted">Nombre comercial</span><input value={values.displayName} onChange={(event) => update("displayName", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required /></label>
          <label className="block sm:col-span-2"><span className="mb-1.5 block text-xs font-medium text-muted">Razón social</span><input value={values.legalName} onChange={(event) => update("legalName", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Zona horaria</span><select value={values.timezone} onChange={(event) => update("timezone", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50"><option value="America/Lima">America/Lima (UTC-5)</option><option value="America/Bogota">America/Bogota (UTC-5)</option><option value="America/Santiago">America/Santiago</option><option value="UTC">UTC</option></select></label>
          <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Día de cobro</span><input type="number" min="1" max="28" value={values.billingDay} onChange={(event) => update("billingDay", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Tarifa mensual (PEN)</span><input type="number" min="1" step="0.01" value={values.defaultMonthlyFee} onChange={(event) => update("defaultMonthlyFee", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" required /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Correo de contacto</span><input type="email" value={values.contactEmail} onChange={(event) => update("contactEmail", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" /></label>
          <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Teléfono de contacto</span><input value={values.contactPhone} onChange={(event) => update("contactPhone", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" /></label>
        </div>

        <div className="mt-7 border-t border-line pt-5"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Cobros por transferencia</p><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Titular Yape</span><input value={values.yapeDisplayName} onChange={(event) => update("yapeDisplayName", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" /></label><label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Número Yape</span><input value={values.yapePhone} onChange={(event) => update("yapePhone", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" /></label><label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Titular Plin</span><input value={values.plinDisplayName} onChange={(event) => update("plinDisplayName", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" /></label><label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Número Plin</span><input value={values.plinPhone} onChange={(event) => update("plinPhone", event.target.value)} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus:border-lime/50" /></label></div></div>

        {error ? <p className="mt-5 rounded-lg border border-red/20 bg-red/5 px-3 py-2.5 text-xs text-red" role="alert">{error}</p> : null}
        {message ? <p className="mt-5 flex items-center gap-2 rounded-lg border border-lime/20 bg-lime/5 px-3 py-2.5 text-xs text-lime" role="status" aria-live="polite"><Check size={14} aria-hidden="true" />{message}</p> : null}
        <button type="submit" disabled={saving} className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-lime px-3.5 text-xs font-semibold text-background disabled:cursor-wait disabled:opacity-60">{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}{saving ? "Guardando…" : "Guardar cambios"}</button>
      </form>

      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6"><div className="flex items-start gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-lime/10 text-lime"><Bot size={17} /></span><div><h3 className="text-base font-semibold text-ink">Integraciones</h3><p className="mt-1 text-sm text-muted">Solo se muestra el estado, nunca los secretos.</p></div></div><div className="mt-6 space-y-3">{integrations.map((integration) => <div key={integration.key} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-soft px-3.5 py-3"><div className="flex items-center gap-3"><IntegrationIcon icon={integration.icon} /><div><p className="text-sm font-medium text-ink">{integration.label}</p><p className="text-xs text-subtle">{integration.key}</p></div></div><span className={`rounded-md px-2 py-1 text-[10px] font-medium ${integration.configured ? "bg-lime/10 text-lime" : "bg-amber/10 text-amber"}`}>{integration.configured ? "Configurado" : "Pendiente"}</span></div>)}</div><div className="mt-5 flex items-start gap-2 rounded-xl border border-line bg-surface-soft px-3.5 py-3 text-xs leading-5 text-muted"><KeyRound size={14} className="mt-0.5 shrink-0 text-blue" />Los secretos se gestionan en Vercel y Neon; no se guardan en la base de datos.</div></section>
    </div>
  );
}
