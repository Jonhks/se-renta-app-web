import "./globals.css";
export const metadata = {
  robots: { index: false, follow: false },
  title: "Se Renta · Piloto CDMX",
  description: "Mapa comunitario de letreros de renta",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <body>{children}</body>
    </html>
  );
}
