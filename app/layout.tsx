import "./globals.css";
export const metadata = {
  robots: { index: false, follow: false },
  title: "Se Renta · Piloto CDMX",
  description: "Prevención comunitaria de fraudes de renta. De la comunidad, para la comunidad.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <body>{children}</body>
    </html>
  );
}
