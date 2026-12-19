"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>No se pudo abrir el mapa</h1>
      <p role="alert">Comprueba la conexión antes de reintentar.</p>
      <button onClick={reset}>Volver a intentar</button>
    </main>
  );
}
