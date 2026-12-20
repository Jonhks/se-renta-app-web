import "./globals.css";
import PwaTools from "./pwa-tools";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  manifest: "/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Se Renta" },
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
  robots: { index: false, follow: false },
  title: "Se Renta · Piloto CDMX",
  description: "Prevención comunitaria de fraudes de renta. De la comunidad, para la comunidad.",
};
export const viewport: Viewport = { themeColor: "#123a31" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <body>{children}<PwaTools /></body>
    </html>
  );
}
