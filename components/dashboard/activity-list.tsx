import { CheckCircle2, CircleAlert, CreditCard } from "lucide-react";

type ActivityItem = {
  id: string;
  label: string;
  detail: string;
  time: string;
  tone: "lime" | "blue" | "amber";
};

const activityIcons = {
  lime: CheckCircle2,
  blue: CreditCard,
  amber: CircleAlert,
};

const activityStyles = {
  lime: "bg-lime/10 text-lime",
  blue: "bg-blue/10 text-blue",
  amber: "bg-amber/10 text-amber",
};

export function ActivityList({ items }: { items: ActivityItem[] }) {
  return (
    <section className="rounded-2xl border border-line bg-surface">
      <div className="border-b border-line px-4 py-4 sm:px-5">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">Registro reciente</p>
        <h2 className="mt-1 text-base font-semibold text-ink">Lo que pasó hoy</h2>
      </div>
      <div className="divide-y divide-line/80">
        {items.map((item) => {
          const Icon = activityIcons[item.tone];
          return (
            <div key={item.label} className="flex gap-3 px-4 py-4 sm:px-5">
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${activityStyles[item.tone]}`}>
                <Icon size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{item.label}</p>
                <p className="mt-0.5 truncate text-xs text-muted">{item.detail}</p>
              </div>
              <time className="whitespace-nowrap text-[11px] text-subtle">{item.time}</time>
            </div>
          );
        })}
        {items.length === 0 ? <div className="px-5 py-10 text-center text-sm text-muted">Todavía no hay actividad registrada.</div> : null}
      </div>
    </section>
  );
}
