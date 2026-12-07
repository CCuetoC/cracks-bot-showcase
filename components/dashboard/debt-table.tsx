import { ArrowUpRight, ChevronRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import type { DebtRow } from "@/lib/academy/queries";

function money(value: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", maximumFractionDigits: 2 }).format(value);
}

export function DebtTable({ rows, limit }: { rows: DebtRow[]; limit?: number }) {
  const visibleRows = limit ? rows.slice(0, limit) : rows;

  return (
    <section className="rounded-2xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-4 sm:px-5">
        <div>
          <div className="flex items-center gap-2">
            <CircleAlert size={15} className="text-amber" />
            <h2 className="text-base font-semibold text-ink">Seguimiento de mensualidades</h2>
          </div>
          <p className="mt-1 text-sm text-muted">Familias que necesitan una acción esta semana</p>
        </div>
        <Link href="/families" className="hidden items-center gap-1 text-xs font-medium text-blue hover:text-ink sm:flex">
          Ver reporte <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className="divide-y divide-line/80">
        {visibleRows.map((row) => (
          <div key={row.id} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
            <span className={`size-2 shrink-0 rounded-full ${row.daysOverdue > 30 ? "bg-red" : "bg-amber"}`} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-sm font-medium text-ink">{row.athlete}</span>
                <span className="text-xs text-subtle">{row.group}</span>
              </div>
              <p className="mt-0.5 truncate text-xs text-muted">{row.guardian} · {row.billingPeriod}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium text-ink">{money(row.balance)}</p>
              <p className={`mt-0.5 text-xs ${row.daysOverdue > 30 ? "text-red" : "text-amber"}`}>
                {row.daysOverdue ? `${row.daysOverdue} días` : "Vence pronto"}
              </p>
            </div>
            <ChevronRight size={15} className="text-subtle" />
          </div>
        ))}
        {visibleRows.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted">
            No hay cargos pendientes para mostrar.
          </div>
        ) : null}
      </div>
    </section>
  );
}
