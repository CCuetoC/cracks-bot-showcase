import { ArrowRight, CheckCircle2, Circle, LockKeyhole } from "lucide-react";
import Link from "next/link";
import type { AcademyOnboardingStep } from "@/lib/academy/queries";

export function ActivationChecklist({ steps }: { steps: AcademyOnboardingStep[] }) {
  const completed = steps.filter((step) => step.complete).length;
  const nextStep = steps.find((step) => !step.complete && !step.blockedBy);

  return (
    <section aria-labelledby="activation-checklist-title" className="rounded-2xl border border-blue/20 bg-blue/5 p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-blue">Primer valor</p>
          <h2 id="activation-checklist-title" className="mt-2 text-lg font-semibold text-ink">Activa tu academia paso a paso</h2>
          <p className="mt-1 max-w-2xl text-sm leading-5 text-muted">Completa estas tareas en el orden que te resulte más cómodo. Cada paso te lleva a una acción real.</p>
        </div>
        <span className="shrink-0 rounded-md border border-blue/25 bg-surface px-2.5 py-1.5 font-mono text-[10px] text-blue" aria-label={`${completed} de ${steps.length} pasos completados`}>
          {completed}/{steps.length} completos
        </span>
      </div>
      <ol className="mt-5 grid gap-2 md:grid-cols-2">
        {steps.map((step) => {
          const isNext = nextStep?.id === step.id;
          const content = (
            <>
              <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ${step.complete ? "bg-lime/10 text-lime" : step.blockedBy ? "bg-surface-raised text-subtle" : "bg-blue/10 text-blue"}`}>
                {step.complete ? <CheckCircle2 size={16} aria-hidden="true" /> : step.blockedBy ? <LockKeyhole size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                  {step.label}
                  {step.complete ? <span className="font-mono text-[9px] uppercase tracking-wider text-lime">Listo</span> : null}
                  {isNext ? <span className="font-mono text-[9px] uppercase tracking-wider text-blue">Siguiente</span> : null}
                </span>
                <span className="mt-1 block text-xs leading-5 text-muted">{step.blockedBy ?? step.description}</span>
              </span>
              {!step.complete && !step.blockedBy ? <ArrowRight size={15} className="mt-1 shrink-0 text-blue" aria-hidden="true" /> : null}
            </>
          );
          return (
            <li key={step.id}>
              {step.complete || step.blockedBy ? (
                <div className="flex gap-3 rounded-xl border border-line bg-surface/60 px-3 py-3">{content}</div>
              ) : (
                <Link href={step.href} className="flex gap-3 rounded-xl border border-line bg-surface px-3 py-3 transition-colors hover:border-blue/40 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/70">{content}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
