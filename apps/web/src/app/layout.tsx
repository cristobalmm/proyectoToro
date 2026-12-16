import type { Metadata, Viewport } from "next";
// Fuentes self-hosted (sin depender de Google en tiempo de build): ADR 0007.
import "@fontsource/big-shoulders-display/700";
import "@fontsource/big-shoulders-display/800";
import "@fontsource/instrument-sans/400";
import "@fontsource/instrument-sans/500";
import "@fontsource/instrument-sans/600";
import "./globals.css";
import { UpdatePrompt } from "@/components/nav/UpdatePrompt";
import { ServiceWorker } from "@/components/pwa/ServiceWorker";

export const metadata: Metadata = {
  title: "proyectoToro",
  description: "Tu coach deportivo adaptativo",
  // iPhone: nombre y modo app al agregarla a la pantalla de inicio (ADR 0024).
  appleWebApp: { capable: true, title: "Toro", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b3a53",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CL">
      <body className="min-h-dvh font-sans antialiased">
        {children}
        <UpdatePrompt />
        <ServiceWorker />
      </body>
    </html>
  );
}
