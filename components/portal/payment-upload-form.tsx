"use client";

import { CheckCircle2, ImagePlus, LoaderCircle, UploadCloud } from "lucide-react";
import { useState } from "react";

type OutstandingCharge = { billingPeriod: string; balance: number; dueDate: string };

export function PaymentUploadForm({
  childName,
  academyId,
  athleteId,
  outstandingCharges,
}: {
  childName?: string;
  academyId?: string;
  athleteId?: string;
  outstandingCharges: OutstandingCharge[];
}) {
  const [file, setFile] = useState<File | null>(null);
  const [billingPeriod, setBillingPeriod] = useState(outstandingCharges[0]?.billingPeriod ?? "");
  const selectedCharge = outstandingCharges.find((charge) => charge.billingPeriod === billingPeriod) ?? outstandingCharges[0];
  const [amount, setAmount] = useState(selectedCharge?.balance.toFixed(2) ?? "");
  const [method, setMethod] = useState<"yape" | "plin">("yape");
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCharge) {
      setError("No hay un saldo pendiente para registrar.");
      return;
    }
    if (!file) {
      setError("Selecciona una foto del comprobante antes de enviarlo.");
      return;
    }

    setIsUploading(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append("image", file);
    formData.append("declaredAmount", amount);
    formData.append("paymentMethod", method);
    if (academyId) formData.append("academyId", academyId);
    if (athleteId) formData.append("athleteId", athleteId);
    formData.append("billingPeriod", selectedCharge.billingPeriod);
    const telegramInitData = (
      window as Window & {
        Telegram?: { WebApp?: { initData?: string } };
      }
    ).Telegram?.WebApp?.initData;
    if (telegramInitData) {
      formData.append("telegramInitData", telegramInitData);
    }

    try {
      const response = await fetch("/api/payments/verify", { method: "POST", body: formData });
      const data = (await response.json()) as { nextStep?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo revisar el comprobante.");
      setResult(data.nextStep ?? "Comprobante recibido para revisión.");
      setFile(null);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "No se pudo revisar el comprobante.");
    } finally {
      setIsUploading(false);
    }
  };

  if (outstandingCharges.length === 0) return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6" aria-live="polite">
      <h2 className="text-base font-semibold text-ink">No hay pagos pendientes</h2>
      <p className="mt-2 text-sm leading-6 text-muted">Cuando exista un cargo abierto para este perfil, podrás enviar aquí su comprobante. El historial y el estado de cuenta siguen disponibles en la pestaña Cuenta.</p>
    </section>
  );

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-lime/10 text-lime"><UploadCloud size={17} aria-hidden="true" /></span><div><h2 className="text-base font-semibold text-ink">Subir comprobante{childName ? ` de ${childName}` : ""}</h2><p className="mt-1 text-sm leading-5 text-muted">Dos proveedores comparan monto, fecha y operación. Si encuentran una diferencia, la academia revisará el comprobante manualmente.</p></div></div>

      <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-surface-soft px-4 py-7 text-center transition-colors hover:border-lime/50 hover:bg-lime/5">
        <ImagePlus size={23} className="text-lime" aria-hidden="true" />
        <span className="mt-3 text-sm font-medium text-ink">{file ? file.name : "Selecciona una foto del comprobante"}</span>
        <span className="mt-1 text-xs text-subtle">JPG, PNG o WEBP · máximo 5 MB</span>
        <input id="payment-receipt" name="receipt" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="sr-only" />
      </label>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Periodo pendiente</span><select id="payment-period" name="billingPeriod" value={selectedCharge?.billingPeriod ?? ""} onChange={(event) => { const charge = outstandingCharges.find((item) => item.billingPeriod === event.target.value); setBillingPeriod(event.target.value); setAmount(charge?.balance.toFixed(2) ?? ""); setError(null); }} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30">{outstandingCharges.map((charge) => <option key={charge.billingPeriod} value={charge.billingPeriod}>{charge.billingPeriod} · saldo S/ {charge.balance.toFixed(2)}</option>)}</select><span className="mt-1 block text-[11px] leading-4 text-subtle">Puedes pagar un periodo pendiente a la vez.</span></label>
        <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Monto pagado</span><div className="flex h-10 items-center rounded-lg border border-line bg-surface-soft px-3"><span className="mr-2 text-sm text-subtle">S/</span><input id="payment-amount" name="amount" type="number" min="0.01" max={selectedCharge?.balance} step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30" /></div><span className="mt-1 block text-[11px] leading-4 text-subtle">Saldo máximo {new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(selectedCharge?.balance ?? 0)}.</span></label>
        <label className="block"><span className="mb-1.5 block text-xs font-medium text-muted">Medio de pago</span><select id="payment-method" name="paymentMethod" value={method} onChange={(event) => setMethod(event.target.value as "yape" | "plin")} className="h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-lime/30"><option value="yape">Yape</option><option value="plin">Plin</option></select></label>
      </div>

      {error ? <p className="mt-4 rounded-lg border border-red/20 bg-red/5 px-3 py-2.5 text-xs leading-5 text-red" role="alert">{error}</p> : null}
      {result ? <p className="mt-4 flex items-start gap-2 rounded-lg border border-lime/20 bg-lime/5 px-3 py-2.5 text-xs leading-5 text-lime" role="status" aria-live="polite"><CheckCircle2 size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{result}</p> : null}

      <button type="submit" disabled={isUploading || Boolean(result)} className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-lime text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60">{isUploading ? <><LoaderCircle size={16} className="animate-spin" /> Revisando…</> : result ? "Comprobante enviado" : "Enviar comprobante"}</button>
    </form>
  );
}
