import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://app.example.com"),
  title: {
    default: "Cracks-Bot | Operaciones de academia",
    template: "%s | Cracks-Bot",
  },
  description:
    "Asistencia, horarios, cobranzas y validación de comprobantes para academias deportivas en Perú.",
  applicationName: "Cracks-Bot",
  openGraph: {
    type: "website",
    url: "https://app.example.com/",
    siteName: "Cracks-Bot",
    locale: "es_PE",
    images: [
      {
        url: "https://app.example.com/brand/cracks-bot-og.jpg",
        secureUrl: "https://app.example.com/brand/cracks-bot-og.jpg",
        type: "image/jpeg",
        width: 906,
        height: 906,
        alt: "Logo de Cracks-Bot",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#091119",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-PE">
      <body>{children}</body>
    </html>
  );
}
