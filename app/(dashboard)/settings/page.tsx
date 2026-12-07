import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { academySettings, academies } from "@/db/schema";
import { AcademySettingsForm } from "@/components/settings/academy-settings-form";
import { getDb } from "@/db";
import { isConfigured } from "@/lib/config/env";
import { getConfiguredVoucherVerifiers } from "@/lib/ai/consensus";
import { isObjectStorageConfigured } from "@/lib/storage/neon-object-storage";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const metadata: Metadata = {
  title: "Configuración",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const context = await resolveAcademyContext();
  if (!context) {
    return <div className="rounded-2xl border border-dashed border-line-strong bg-surface px-5 py-12 text-center text-sm text-muted">Selecciona una academia para editar su configuración.</div>;
  }

  const [row] = await getDb()
    .select({ academy: academies, settings: academySettings })
    .from(academies)
    .leftJoin(academySettings, eq(academySettings.academyId, academies.id))
    .where(eq(academies.id, context.academy.id))
    .limit(1);

  if (!row) return <div className="rounded-2xl border border-red/20 bg-red/5 px-5 py-12 text-center text-sm text-red">No se encontró la academia activa.</div>;

  const integrations = [
    { label: "Neon PostgreSQL", key: "DATABASE_URL", configured: isConfigured(process.env.DATABASE_URL), icon: "database" as const },
    { label: "Telegram · grammY", key: "TELEGRAM_BOT_TOKEN", configured: isConfigured(process.env.TELEGRAM_BOT_TOKEN), icon: "bot" as const },
    { label: "Verificación automática (consenso)", key: "dos proveedores de comprobantes", configured: Boolean(getConfiguredVoucherVerifiers().primary && getConfiguredVoucherVerifiers().secondary), icon: "sparkles" as const },
    { label: "Neon Object Storage", key: "NEON_STORAGE_BUCKET", configured: isObjectStorageConfigured(), icon: "database" as const },
  ];

  return (
    <div className="space-y-7">
      <section><p className="font-mono text-[11px] uppercase tracking-[0.18em] text-subtle">Sistema</p><h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl">Configuración</h2><p className="mt-2 max-w-xl text-sm leading-6 text-muted">Configura {row.academy.displayName} y revisa las conexiones necesarias para su operación.</p></section>
      <AcademySettingsForm initial={{ academyId: row.academy.id, displayName: row.academy.displayName, legalName: row.academy.legalName, timezone: row.academy.timezone, contactEmail: row.academy.contactEmail ?? "", contactPhone: row.academy.contactPhone ?? "", defaultMonthlyFee: row.settings?.defaultMonthlyFee ?? "", billingDay: String(row.settings?.billingDay ?? 5), yapeDisplayName: row.settings?.yapeDisplayName ?? "", yapePhone: row.settings?.yapePhone ?? "", plinDisplayName: row.settings?.plinDisplayName ?? "", plinPhone: row.settings?.plinPhone ?? "" }} integrations={integrations} />
    </div>
  );
}
