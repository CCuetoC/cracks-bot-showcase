import { DashboardShell } from "@/components/layout/dashboard-shell";
import { requireAcademyPageAccess } from "@/lib/auth/guards";
import { resolveAcademyContext } from "@/lib/auth/tenant";
import { isDemoMode } from "@/lib/config/env";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const actor = await requireAcademyPageAccess("/");
  const context = await resolveAcademyContext({ actor });

  if (!context && !isDemoMode()) {
    redirect("/platform");
  }

  return (
    <DashboardShell academy={context?.academy ?? null} actor={context?.actor ?? actor}>
      {children}
    </DashboardShell>
  );
}
