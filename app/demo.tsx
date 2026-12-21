"use client";
import { useState } from "react";
import Atlas from "./atlas";
import type { search } from "@/lib/policy";

const examples = [
  ["Roma", "Letrero en la esquina", 19.415, -99.162, 12500, "black"],
  [
    "Centro",
    "Se solicitó un anticipo antes de la visita",
    19.433,
    -99.135,
    8500,
    "yellow",
  ],
  ["Coyoacán", "Letrero observado por vecinos", 19.348, -99.163, null, "green"],
  ["Polanco", "Ya no se observa el letrero", 19.433, -99.2, 23800, "gray"],
  ["Del Valle", "Aviso visto desde la calle", 19.382, -99.16, 14500, "black"],
  [
    "Lindavista",
    "Señales contradictorias sobre el depósito",
    19.495,
    -99.125,
    9600,
    "yellow",
  ],
  [
    "Iztapalapa",
    "Letrero observado en dos recorridos",
    19.36,
    -99.095,
    7500,
    "green",
  ],
  ["Santa Fe", "Posiblemente retirado", 19.372, -99.256, 17500, "gray"],
] as const;
export default function Demo({
  filters,
  today,
}: {
  filters: ReturnType<typeof search>;
  today: number;
}) {
  const [price, setPrice] = useState(8500);
  const [posted, post] = useState(false);
  const [vote, choose] = useState("");
  const f = filters.rpc;
  const date = (days: number) =>
    new Date(today + days * 86400000).toISOString();
  const rows = examples
    .map(([zone, note, lat, lng, price, state], i) => ({
      id: "demo-" + i,
      lat,
      lng,
      price,
      state,
      description: "Simulación · " + zone + " · " + note,
      created_at: date(-i),
      expires_at: date(14 - i),
      mine: null,
      owned: false,
    }))
    .filter(
      (r) =>
        !filters.invalid &&
        !f.page_index &&
        r.lat >= f.s &&
        r.lat <= f.n &&
        r.lng >= f.w &&
        r.lng <= f.e &&
        (!f.signal_filter || r.state === f.signal_filter) &&
        (f.low_price === null ||
          (r.price !== null && r.price >= f.low_price)) &&
        (f.high_price === null ||
          (r.price !== null && r.price <= f.high_price)) &&
        r.description.toLowerCase().includes(f.keywords.toLowerCase()),
    );
  return (
    <>
      <section id="crear-aviso">
        <h2>Practica con un aviso ficticio</h2>
        <p>
          Solo en esta página. No guardamos datos ni otorgamos puntos. Las
          alertas comunitarias no demuestran fraude.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            post(true);
          }}
        >
          <label>
            Precio simulado en MXN
            <input
              type="number"
              required
              min={1}
              max={10000000}
              value={price || ""}
              onChange={(e) => setPrice(Number(e.target.value))}
              disabled={posted}
            />
          </label>
          {posted ? (
            <button key="edit" type="button" onClick={() => post(false)}>
              Editar ejemplo
            </button>
          ) : (
            <button key="create">Crear aviso simulado</button>
          )}
        </form>
        {posted && (
          <p role="status">
            Roma · ${price.toLocaleString("es-MX")} MXN · Sin consenso ·
            Vigencia de ejemplo de 14 días.
          </p>
        )}
        <h3>Valida otro aviso</h3>
        <p>
          Un letrero en Centro pide pagar antes de visitar. ¿Qué señal
          compartirías?
        </p>
        <div className="signals">
          {["Sigue disponible", "Posible riesgo", "Inactivo"].map((v) => (
            <button
              key={v}
              aria-pressed={vote === v}
              onClick={() => choose(vote === v ? "" : v)}
            >
              {v}
            </button>
          ))}
        </div>
        <p role="status">
          {vote
            ? "Señal simulada · " + vote + ". Pulsa de nuevo para retirarla."
            : "Sin señal. Verifica antes de entregar dinero."}
        </p>
      </section>
      <Atlas
        rows={rows}
        filters={filters}
        protectedIds={[]}
        signed={false}
        flags={{ publishing: false, confirmations: false, inactivity: false }}
      />
    </>
  );
}
