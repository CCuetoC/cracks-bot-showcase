"use client";

import { CheckCircle2, Clock3, Eye, FileWarning, LoaderCircle, Search, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PaymentQueueRow } from "@/lib/academy/queries";
import type { PaymentReviewCharge } from "@/lib/academy/queries";
import { formatLimaDateTime } from "@/lib/time";
import { paymentStatusLabel } from "@/lib/ui/copy";
import { isValidPaymentAmount, parsePaymentAmountCents } from "@/lib/payments/amount";

type Filter = "all" | "pending" | "review" | "verified" | "rejected";

const statusMeta = {
  verified: { label: "Verificado", icon: CheckCircle2, className: "bg-lime/10 text-lime" },
  pending: { label: "Pendiente", icon: Clock3, className: "bg-amber/10 text-amber" },
  review: { label: "Revisar", icon: FileWarning, className: "bg-red/10 text-red" },
  rejected: { label: "Rechazado", icon: FileWarning, className: "bg-red/10 text-red" },
};

function displayStatus(status: PaymentQueueRow["status"]): Exclude<Filter, "all"> {
  if (status === "verified") return "verified";
  if (status === "needs_review") return "review";
  if (status === "rejected") return "rejected";
  return "pending";
}

function money(value: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", maximumFractionDigits: 2 }).format(value);
}

type ReviewRequest = { payment: PaymentQueueRow; action: "approve" | "reject"; chargeId: string | null; reviewedAmount: string };

export function PaymentsReview({
  payments: initialPayments,
  charges,
  academyId,
  canReview,
}: {
  payments: PaymentQueueRow[];
  charges: PaymentReviewCharge[];
  academyId: string;
  canReview: boolean;
}) {
  const [payments, setPayments] = useState(initialPayments);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [selectedChargeByPayment, setSelectedChargeByPayment] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pendingReview, setPendingReview] = useState<ReviewRequest | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const reviewDialogRef = useRef<HTMLDivElement>(null);
  const processingIdRef = useRef(processingId);
  const dialogOpen = pendingReview !== null;
  const pendingPaymentId = pendingReview?.payment.id ?? null;

  useEffect(() => {
    processingIdRef.current = processingId;
  }, [processingId]);

  useEffect(() => {
    if (!dialogOpen || !pendingPaymentId) return;
    const dialog = reviewDialogRef.current;
    if (!dialog) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusableSelector = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = () => [...dialog.querySelectorAll<HTMLElement>(focusableSelector)];
    const initial = dialog.querySelector<HTMLElement>("[data-dialog-initial-focus]") ?? focusable()[0];
    initial?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (processingIdRef.current !== pendingPaymentId) setPendingReview(null);
        return;
      }
      if (event.key !== "Tab") return;

      const elements = focusable();
      const first = elements[0];
      const last = elements.at(-1);
      if (!first || !last) {
        event.preventDefault();
      } else if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [dialogOpen, pendingPaymentId]);

  const filteredPayments = useMemo(
    () =>
      payments.filter((payment) => {
        const matchesFilter = filter === "all" || displayStatus(payment.status) === filter;
        const normalizedQuery = query.toLowerCase();
        const matchesQuery = [payment.guardian, payment.athlete, payment.operation]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
        return matchesFilter && matchesQuery;
      }),
    [filter, payments, query],
  );

  const requestReview = (payment: PaymentQueueRow, action: "approve" | "reject") => {
    const matchingCharges = charges.filter((charge) => charge.athleteId === payment.athleteId);
    const chargeId = selectedChargeByPayment[payment.id] ?? matchingCharges.find((charge) => charge.billingPeriod === payment.billingPeriod)?.id ?? matchingCharges[0]?.id;
    if (action === "approve" && !chargeId) {
      setError("No hay un cargo abierto para asignar este comprobante.");
      return;
    }
    setRejectReason(payment.reason ?? "");
    setPendingReview({
      payment,
      action,
      chargeId: chargeId ?? null,
      reviewedAmount: action === "approve" ? (payment.extractedAmount ?? payment.amount).toFixed(2) : "",
    });
  };

  const review = async (request: ReviewRequest, reason: string | null) => {
    const { payment, action, chargeId, reviewedAmount } = request;
    setProcessingId(payment.id);
    setError(null);
    try {
      const response = await fetch("/api/payments/review", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          academyId,
          receiptId: payment.id,
          action,
          chargeId,
          reason,
          ...(action === "approve" ? { reviewedAmount } : {}),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo actualizar el comprobante.");
      setPayments((current) => current.map((item) => item.id === payment.id ? { ...item, status: action === "approve" ? "verified" : "rejected" } : item));
      setPendingReview(null);
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "No se pudo actualizar el comprobante.");
    } finally {
      setProcessingId(null);
    }
  };

  const confirmReview = async () => {
    if (!pendingReview) return;
    if (pendingReview.action === "approve") {
      const amountCents = parsePaymentAmountCents(pendingReview.reviewedAmount);
      const charge = charges.find((item) => item.id === pendingReview.chargeId);
      if (!isValidPaymentAmount(pendingReview.reviewedAmount) || amountCents === null) {
        setError("Ingresa un monto mayor que cero con hasta dos decimales.");
        return;
      }
      if (!charge || amountCents > Math.round(charge.balance * 100)) {
        setError("El monto confirmado supera el saldo que aparece disponible. Actualiza los datos y vuelve a revisar.");
        return;
      }
    }
    if (pendingReview.action === "reject" && !rejectReason.trim()) {
      setError("Escribe un motivo para rechazar el comprobante.");
      return;
    }
    await review(pendingReview, pendingReview.action === "reject" ? rejectReason.trim() : null);
  };

  const openReceipt = async (paymentId: string) => {
    try {
      const response = await fetch(`/api/payments/file?academyId=${academyId}&receiptId=${paymentId}`);
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error ?? "No se pudo abrir el comprobante.");
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (fileError) {
      setError(fileError instanceof Error ? fileError.message : "No se pudo abrir el comprobante.");
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface">
      <div className="border-b border-line px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2"><Sparkles size={16} className="text-lime" aria-hidden="true" /><h2 className="text-base font-semibold text-ink">Cola de comprobantes</h2></div>
          <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-soft px-3 text-xs text-muted lg:w-64">
            <Search size={14} aria-hidden="true" /><input aria-label="Buscar por operación, atleta o apoderado" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar operación" className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-subtle" />
          </label>
        </div>
        <div className="mt-4 flex gap-1 rounded-lg bg-surface-soft p-1 sm:w-fit">
          {(["all", "pending", "review", "verified", "rejected"] as Filter[]).map((item) => (
            <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)} className={`rounded-md px-3 py-1.5 text-xs transition-colors ${filter === item ? "bg-surface-raised text-ink" : "text-subtle hover:text-muted"}`}>
              {item === "all" ? "Todos" : item === "pending" ? "Pendientes" : item === "review" ? "Revisar" : item === "verified" ? "Verificados" : "Rechazados"}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-line/80">
        {filteredPayments.map((payment) => {
          const meta = statusMeta[displayStatus(payment.status)];
          const Icon = meta.icon;
          return (
            <div key={payment.id} className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-soft font-mono text-[10px] uppercase text-subtle">{payment.method}</span>
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline gap-2"><p className="text-sm font-medium text-ink">{payment.guardian}</p><span className="font-mono text-[10px] text-subtle">{payment.athlete}</span></div><p className="mt-1 text-xs text-muted">Periodo {payment.billingPeriod} · Op. {payment.operation} · {formatLimaDateTime(payment.submittedAt)}</p></div>
              <div className="flex flex-col gap-3 sm:items-end"><div className="flex items-center justify-between gap-4"><div className="text-right text-xs"><p className="font-semibold text-ink">Declarado: {money(payment.amount)}</p><p className="mt-1 text-muted">Extraído: {payment.extractedAmount === null ? "No disponible" : money(payment.extractedAmount)}</p></div><span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium ${meta.className}`}><Icon size={12} aria-hidden="true" />{paymentStatusLabel(payment.status)}</span><button type="button" aria-label={`Abrir comprobante de ${payment.athlete}`} onClick={() => void openReceipt(payment.id)} className="rounded-lg border border-line p-2 text-subtle hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/50"><Eye size={15} aria-hidden="true" /></button></div>{canReview && (payment.status === "pending_review" || payment.status === "needs_review") ? <div className="flex flex-wrap items-center justify-end gap-2"><select aria-label={`Cargo para ${payment.athlete}`} value={selectedChargeByPayment[payment.id] ?? ""} onChange={(event) => setSelectedChargeByPayment((current) => ({ ...current, [payment.id]: event.target.value }))} className="h-8 max-w-52 rounded-lg border border-line bg-surface-soft px-2 text-[11px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-blue/30"><option value="">Seleccionar cargo</option>{charges.filter((charge) => charge.athleteId === payment.athleteId).map((charge) => <option key={charge.id} value={charge.id}>{charge.billingPeriod} · saldo S/ {charge.balance.toFixed(2)}</option>)}</select><button type="button" disabled={processingId === payment.id} onClick={() => requestReview(payment, "approve")} className="inline-flex h-8 items-center gap-1 rounded-lg bg-lime px-2.5 text-[11px] font-semibold text-background disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/50">{processingId === payment.id ? <LoaderCircle size={12} className="animate-spin" /> : <CheckCircle2 size={12} aria-hidden="true" />}Aprobar y aplicar al cargo</button><button type="button" disabled={processingId === payment.id} onClick={() => requestReview(payment, "reject")} className="h-8 rounded-lg border border-red/30 px-2.5 text-[11px] font-medium text-red disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red/50">Rechazar</button></div> : null}</div>
            </div>
          );
        })}
        {filteredPayments.length === 0 ? <div className="px-5 py-10 text-center text-sm text-muted">No hay comprobantes para este filtro.</div> : null}
      </div>
      {error ? <p className="border-t border-red/20 bg-red/5 px-5 py-3 text-xs leading-5 text-red" role="alert">{error}</p> : null}
      {pendingReview ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-5" role="presentation"><div ref={reviewDialogRef} role="dialog" aria-modal="true" aria-labelledby="review-dialog-title" className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl"><h2 id="review-dialog-title" className="text-base font-semibold text-ink">{pendingReview.action === "approve" ? "Confirmar aplicación" : "Rechazar comprobante"}</h2>{pendingReview.action === "approve" ? <><dl className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface-soft p-3 text-sm"><div><dt className="text-xs text-muted">Monto declarado</dt><dd className="mt-1 font-semibold text-ink">{money(pendingReview.payment.amount)}</dd></div><div><dt className="text-xs text-muted">Monto extraído</dt><dd className="mt-1 font-semibold text-ink">{pendingReview.payment.extractedAmount === null ? "No disponible" : money(pendingReview.payment.extractedAmount)}</dd></div></dl><p className="mt-3 text-sm leading-6 text-muted">Confirma cuánto se aplicará al cargo de {pendingReview.payment.billingPeriod} de {pendingReview.payment.athlete}. Puede ser un pago parcial.</p><label htmlFor="reviewed-payment-amount" className="mt-4 block text-xs font-medium text-muted">Monto confirmado (S/)<input id="reviewed-payment-amount" name="reviewedAmount" type="number" inputMode="decimal" min="0.01" step="0.01" max={charges.find((item) => item.id === pendingReview.chargeId)?.balance} autoComplete="off" data-dialog-initial-focus value={pendingReview.reviewedAmount} onChange={(event) => setPendingReview((current) => current ? { ...current, reviewedAmount: event.target.value } : current)} aria-describedby="reviewed-payment-amount-help" className="mt-1 h-10 w-full rounded-lg border border-line bg-surface-soft px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-blue/50" /></label><p id="reviewed-payment-amount-help" className="mt-1 text-xs leading-5 text-muted">Saldo disponible: {money(charges.find((item) => item.id === pendingReview.chargeId)?.balance ?? 0)}. El saldo vigente se vuelve a validar al confirmar.</p></> : <><p className="mt-2 text-sm leading-6 text-muted">Indica por qué el comprobante de {pendingReview.payment.athlete} no puede aprobarse.</p><label className="mt-4 block text-xs font-medium text-muted">Motivo del rechazo<textarea required data-dialog-initial-focus value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} rows={4} className="mt-1 w-full rounded-lg border border-line bg-surface-soft px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-red/30" /></label></>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={processingId === pendingReview.payment.id} onClick={() => setPendingReview(null)} className="h-10 rounded-lg border border-line px-3 text-xs text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/50 disabled:opacity-50">Cancelar</button><button type="button" onClick={() => void confirmReview()} disabled={processingId === pendingReview.payment.id} className={`h-10 rounded-lg px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/50 disabled:opacity-50 ${pendingReview.action === "approve" ? "bg-lime text-background" : "bg-red text-white"}`}>{processingId === pendingReview.payment.id ? "Guardando…" : pendingReview.action === "approve" ? "Confirmar y aplicar" : "Rechazar comprobante"}</button></div></div></div> : null}
    </section>
  );
}
