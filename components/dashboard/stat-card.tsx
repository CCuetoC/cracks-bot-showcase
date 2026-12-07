import type { LucideIcon } from "lucide-react";

type StatCardProps = {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  accent: "lime" | "blue" | "amber" | "red";
};

const accentClasses = {
  lime: "bg-lime/10 text-lime border-lime/20",
  blue: "bg-blue/10 text-blue border-blue/20",
  amber: "bg-amber/10 text-amber border-amber/20",
  red: "bg-red/10 text-red border-red/20",
};

export function StatCard({ label, value, detail, icon: Icon, accent }: StatCardProps) {
  return (
    <article className="rounded-2xl border border-line bg-surface px-4 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-subtle">{label}</span>
        <span className={`flex size-8 items-center justify-center rounded-lg border ${accentClasses[accent]}`}>
          <Icon size={15} strokeWidth={1.8} />
        </span>
      </div>
      <div className="mt-5 flex items-baseline gap-2">
        <strong className="text-2xl font-semibold tracking-tight text-ink">{value}</strong>
        <span className="text-xs text-subtle">{detail}</span>
      </div>
    </article>
  );
}
