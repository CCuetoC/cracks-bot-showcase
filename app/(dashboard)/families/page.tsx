import type { Metadata } from "next";
import { FamiliesManager } from "@/components/families/families-manager";
import { getAcademyDebtReport, getAcademyFamilies } from "@/lib/academy/queries";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const metadata: Metadata = {
  title: "Familias y cobranzas",
};

export const dynamic = "force-dynamic";

export default async function FamiliesPage() {
  const context = await resolveAcademyContext();
  if (!context) return <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-12 text-center text-sm text-muted">Selecciona una academia para ver sus familias.</div>;
  const [families, debts] = await Promise.all([
    getAcademyFamilies(context.academy.id),
    getAcademyDebtReport(context.academy.id),
  ]);
  return <FamiliesManager academyId={context.academy.id} initialFamilies={families} initialDebts={debts} />;
}
