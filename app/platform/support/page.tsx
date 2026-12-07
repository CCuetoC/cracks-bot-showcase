import type { Metadata } from "next";
import { Activity, ShieldCheck } from "lucide-react";
import { formatLimaDateTime } from "@/lib/time";
import { academyStatusLabel } from "@/lib/ui/copy";
import { getPlatformAudit } from "@/lib/platform/queries";

export const metadata: Metadata = { title: "Registro de eventos" };
export const dynamic = "force-dynamic";

export default async function PlatformSupportPage() {
  const audit = await getPlatformAudit(50);
  return (
    <div className="space-y-7">
      <section>
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-blue">Control de plataforma</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">Registro de eventos</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Consulta los cambios y acciones administrativas recientes de la plataforma.
        </p>
      </section>

      <section className="rounded-2xl border border-line bg-surface">
        <div className="flex items-center gap-2 border-b border-line px-4 py-4 sm:px-5">
          <ShieldCheck size={16} className="text-blue" />
          <div>
            <h2 className="text-base font-semibold text-ink">Actividad reciente</h2>
            <p className="mt-1 text-sm text-muted">{audit.length} eventos más recientes · hora de Perú</p>
          </div>
        </div>
        <div className="divide-y divide-line/80">
          {audit.map((item) => (
            <div key={item.id} className="flex items-start gap-3 px-4 py-4 sm:px-5">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue/10 text-blue">
                <Activity size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">
                  {item.academyStatus ? "Estado de academia actualizado" : item.action.replaceAll(".", " · ")}
                </p>
                {item.academyStatus ? (
                  <p className="mt-1 text-xs font-medium text-blue">
                    Nuevo estado: {academyStatusLabel(item.academyStatus)}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-muted">
                  {item.entityType.replaceAll("_", " ")} · {item.actor ?? "Sistema"}
                  {item.entityId ? ` · ${item.entityId.slice(0, 8)}` : ""}
                </p>
              </div>
              <time dateTime={item.createdAt.toISOString()} className="shrink-0 text-[11px] text-subtle">
                {formatLimaDateTime(item.createdAt)}
              </time>
            </div>
          ))}
          {audit.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-muted">Todavía no hay eventos de auditoría.</div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
