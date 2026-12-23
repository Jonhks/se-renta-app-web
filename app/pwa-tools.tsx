"use client";

import { useEffect, useState } from "react";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function PwaTools() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    const check = () => setInstalled(display.matches || (navigator as Navigator & {standalone?: boolean}).standalone === true);
    check();
    const available = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); };
    const done = () => { setInstalled(true); setEvent(null); setStatus("Aplicación instalada."); };
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", done);
    display.addEventListener("change", check);
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        setStatus("La instalación puede depender de tu navegador.");
      });
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", done);
      display.removeEventListener("change", check);
    };
  }, []);
  async function install() {
    if (!event) return;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      setStatus(choice.outcome === "accepted" ? "Solicitud de instalación aceptada." : "Puedes instalarla más adelante.");
    } catch {
      setStatus("No se pudo abrir la instalación. Usa las instrucciones de tu navegador.");
    } finally { setEvent(null); }
  }
  if (installed) return null;
  return (
    <aside className="pwa-tools" aria-labelledby="pwa-title">
      <h2 id="pwa-title">Lleva Se Renta contigo</h2>
      {event && <button type="button" onClick={install}>Instalar Se Renta</button>}
      <details>
        <summary>Cómo agregar a tu pantalla de inicio</summary>
        <p>iPhone: en Safari, abre Compartir y elige Agregar a inicio. Android: en Chrome, abre el menú y selecciona Instalar aplicación o Agregar a pantalla de inicio, si aparece.</p>
        <p>En computadora, busca la opción de instalación de tu navegador. El mapa y las aportaciones requieren conexión a internet.</p>
      </details>
      <p role="status">{status}</p>
    </aside>
  );
}
