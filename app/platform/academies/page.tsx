import type { Metadata } from "next";
import { AcademyControl } from "@/components/platform/academy-control-clean";
import { getCurrentActor } from "@/lib/auth/session";
import { getPlatformAcademies } from "@/lib/platform/queries";

export const metadata: Metadata = { title: "Academias" };
export const dynamic = "force-dynamic";

export default async function PlatformAcademiesPage() {
  const [academies, actor] = await Promise.all([getPlatformAcademies(), getCurrentActor()]);
  const canMutate = actor?.platformRole === "platform_owner" || actor?.platformRole === "platform_admin";
  return <div className="space-y-7"><section><p className="font-mono text-[11px] uppercase tracking-[0.18em] text-blue">Administración de plataforma</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">Academias</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Crea academias, revisa miembros y controla su estado operativo.</p></section><AcademyControl initialAcademies={academies} canMutate={canMutate} /></div>;
}
