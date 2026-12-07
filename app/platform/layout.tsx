import { PlatformShell } from "@/components/layout/platform-shell";
import { requirePlatformPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function PlatformLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const actor = await requirePlatformPageAccess("/platform");

  return <PlatformShell actor={actor}>{children}</PlatformShell>;
}
