import type { Metadata } from "next";
import { PlatformPlaceholder } from "@/components/platform/platform-placeholder";

export const metadata: Metadata = { title: "Configuración de plataforma" };

export default function PlatformSettingsPage() {
  return <PlatformPlaceholder section="settings" />;
}
