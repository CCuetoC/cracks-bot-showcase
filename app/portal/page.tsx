import type { Metadata } from "next";
import Script from "next/script";
import { ParentPortal } from "@/components/portal/parent-portal";
import { isDemoMode } from "@/lib/config/env";

export const metadata: Metadata = {
  title: "Portal de apoderados",
  description: "Clases y comprobantes de pago de Cracks-Bot.",
};

export default function PortalPage() {
  return (
    <>
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
      <ParentPortal demoEnabled={isDemoMode()} />
    </>
  );
}
