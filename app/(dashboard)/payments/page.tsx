import type { Metadata } from "next";
import { CheckCircle2, Clock3, FileCheck2, Sparkles } from "lucide-react";
import { PaymentsReview } from "@/components/payments/payments-review";
import { getConfiguredVoucherVerifiers } from "@/lib/ai/consensus";
import { getAcademyPaymentSummary, getPaymentQueue, getPaymentReviewCharges } from "@/lib/academy/queries";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const metadata: Metadata = {
  title: "Comprobantes",
};

export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  const context = await resolveAcademyContext();
  if (!context) return <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-12 text-center text-sm text-muted">Selecciona una academia para ver los comprobantes.</div>;
  const [payments, summary, charges] = await Promise.all([
    getPaymentQueue(context.academy.id),
    getAcademyPaymentSummary(context.academy.id),
    getPaymentReviewCharges(context.academy.id),
  ]);
  const canReview = context.actor.platformRole === "platform_owner" || context.actor.platformRole === "platform_admin" || ["academy_owner", "academy_admin", "finance"].includes(context.membership?.role ?? "");
  const configuredVerifiers = getConfiguredVoucherVerifiers();
  const consensusReady = Boolean(configuredVerifiers.primary && configuredVerifiers.secondary);

  return (
    <div className="space-y-7">
      <section>
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-lime">Control de pagos</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">Comprobantes</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Revisa los comprobantes recibidos. Dos proveedores comparan los datos y las excepciones pasan a revisión humana antes de aplicar un pago.</p>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-center justify-between"><span className="text-xs text-subtle">Comprobantes recibidos</span><FileCheck2 size={16} className="text-blue" /></div><p className="mt-3 text-2xl font-semibold text-ink">{summary.received}</p><p className="mt-1 text-xs text-blue">total persistido</p></div>
        <div className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-center justify-between"><span className="text-xs text-subtle">Pendientes</span><Clock3 size={16} className="text-amber" /></div><p className="mt-3 text-2xl font-semibold text-ink">{summary.pending}</p><p className="mt-1 text-xs text-amber">Requieren revisión</p></div>
        <div className="rounded-2xl border border-line bg-surface p-5"><div className="flex items-center justify-between"><span className="text-xs text-subtle">Verificados</span><Sparkles size={16} className="text-lime" /></div><p className="mt-3 text-2xl font-semibold text-ink">{summary.verified}</p><p className="mt-1 flex items-center gap-1 text-xs text-lime"><CheckCircle2 size={12} /> con estado auditado</p></div>
      </section>

      <section className={`rounded-xl border px-4 py-3 text-xs leading-5 ${consensusReady ? "border-lime/20 bg-lime/5 text-lime" : "border-amber/20 bg-amber/5 text-amber"}`} role="status"><strong>{consensusReady ? "Verificación automática activa." : "Verificación automática incompleta."}</strong> {consensusReady ? "Dos proveedores extraen y comparan monto, fecha y operación. Los casos que no coinciden pasan a revisión manual." : "Falta configurar un proveedor; los comprobantes siguen disponibles para revisión manual."}</section>
      <PaymentsReview payments={payments} charges={charges} academyId={context.academy.id} canReview={canReview} />
    </div>
  );
}
