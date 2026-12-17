"use client";
import { useEffect, useRef, useState } from "react";
import { submit } from "./actions";
const states = {
  green: ["#087655", "Confirmado por vecinos"],
  yellow: ["#a86400", "Posible fraude"],
  gray: ["#737780", "Probablemente inactivo"],
  black: ["#192321", "Sin consenso"],
};
type Row = {
  id: string;
  lat: number;
  lng: number;
  price: number | null;
  description: string | null;
  state: keyof typeof states;
  mine: string | null;
  owned: boolean;
  created_at: string;
  expires_at: string;
};
export default function Atlas({
  rows,
  signed,
}: {
  rows: Row[];
  signed: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [coords, locate] = useState<number[]>([]);
  useEffect(() => {
    let disposed = false;
    let map: import("leaflet").Map | undefined;
    import("leaflet").then((L) => {
      if (disposed || !ref.current) return;
      map = L.map(ref.current).setView([19.419, -99.15], 12);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
        maxZoom: 18,
      }).addTo(map);
      for (const r of rows) {
        L.circleMarker([r.lat, r.lng], {
          radius: 10,
          fillColor: states[r.state][0],
          color: "white",
          weight: 2,
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip(states[r.state][1])
          .on("click", () => document.getElementById(r.id)?.focus());
      }
      if (signed) map.on("click", (e) => locate([e.latlng.lat, e.latlng.lng]));
    });
    return () => {
      disposed = true;
      map?.remove();
    };
  }, [rows, signed]);
  function fields(r?: Row) {
    return (
      <form action={submit}>
        <input type="hidden" name="action" value="save" />
        <input type="hidden" name="target" value={r?.id || ""} />
        {!r && (
          <>
            <p>Selecciona el punto en el mapa o escribe las coordenadas.</p>
            {["lat", "lng"].map((key, i) => (
              <label key={key}>
                {i ? "Longitud" : "Latitud"}
                <input
                  type="number"
                  step="any"
                  required
                  name={key}
                  min={i ? -99.38 : 19.04}
                  max={i ? -98.93 : 19.61}
                  key={coords[i]}
                  defaultValue={coords[i]?.toFixed(3)}
                />
              </label>
            ))}
          </>
        )}
        <label>
          Renta mensual en MXN
          <input
            type="number"
            name="price"
            min="1"
            defaultValue={r?.price ?? ""}
          />
        </label>
        <label>
          Descripción sin datos personales
          <input
            name="details"
            maxLength={500}
            defaultValue={r?.description || ""}
          />
        </label>
        <button>Guardar reporte</button>
      </form>
    );
  }
  return (
    <>
      <div ref={ref} className="map" aria-label="Mapa de reportes en CDMX" />
      {signed ? (
        <details open={coords.length > 0}>
          <summary>＋ Reportar un letrero</summary>
          {fields()}
        </details>
      ) : (
        <p>Para reportar o votar necesitas una cuenta de Google.</p>
      )}
      <h2>{rows.length} reportes visibles</h2>
      {rows.map((r) => (
        <article tabIndex={-1} key={r.id} id={r.id}>
          <strong style={{ color: states[r.state][0] }}>
            {states[r.state][1]}
          </strong>
          <h2>
            {r.price
              ? "$" + r.price.toLocaleString("es-MX") + " MXN"
              : "Precio por confirmar"}
          </h2>
          <p>{r.description}</p>
          <p>
            {r.lat}, {r.lng} · Visto el {r.created_at.slice(0, 10)} · Vence el{" "}
            {r.expires_at.slice(0, 10)}
          </p>
          {signed &&
            (r.owned ? (
              <details>
                <summary>Editar</summary>
                {fields(r)}
              </details>
            ) : (
              <form action={submit}>
                <input type="hidden" name="action" value="vote" />
                <input type="hidden" name="target" value={r.id} />
                {Object.entries({
                  confirm: "Sigue disponible",
                  possible: "Posible fraude",
                  inactive: "Inactivo",
                  fraud: "Reportar fraude",
                }).map(([k, label]) => (
                  <button
                    key={k}
                    name="choice"
                    value={r.mine === k ? "" : k}
                    aria-pressed={r.mine === k}
                  >
                    {r.mine === k ? "Retirar · " : ""}
                    {label}
                  </button>
                ))}
              </form>
            ))}
        </article>
      ))}
    </>
  );
}
