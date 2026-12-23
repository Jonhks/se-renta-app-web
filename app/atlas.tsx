"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { submit } from "./actions";
import { zones, type search } from "@/lib/policy";
const states = {
  green: ["#087655", "Predominan las confirmaciones"],
  yellow: ["#905500", "Posible fraude"],
  gray: ["#555b64", "Probablemente inactivo"],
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
  rows: results,
  protectedIds,
  filters,
  flags,
  signed,
  demo = false,
}: {
  rows: Row[];
  protectedIds: string[];
  filters: ReturnType<typeof search>;
  flags: { publishing: boolean; confirmations: boolean; inactivity: boolean };
  signed: boolean;
  demo?: boolean;
}) {
  const { rpc, zone } = filters;
  const back = new URLSearchParams({
    zone,
    min: String(rpc.low_price ?? ""),
    max: String(rpc.high_price ?? ""),
    q: rpc.keywords,
    state: rpc.signal_filter || "",
    page: String(rpc.page_index),
  });
  function link(page: number) {
    const q = new URLSearchParams(back);
    q.set("page", String(page));
    return "/?" + q + "#resultados";
  }
  const ref = useRef<HTMLDivElement>(null);
  const [coords, locate] = useState<number[]>([]);
  const layer = useRef<import("leaflet").TileLayer | null>(null);
  const [tileFailure, setTileFailure] = useState(false);
  const rows = results.slice(0, 50);
  useEffect(() => {
    if (window.location.hash === "#crear-aviso") {
      const form = document.getElementById("crear-aviso");
      if (form instanceof HTMLDetailsElement) form.open = true;
    }
  }, []);
  useEffect(() => {
    let disposed = false;
    let map: import("leaflet").Map | undefined;
    import("leaflet").then((L) => {
      if (disposed || !ref.current) return;
      map = L.map(ref.current, { scrollWheelZoom: false });
      map.fitBounds(
        [
          [rpc.s, rpc.w],
          [rpc.n, rpc.e],
        ],
        { padding: [10, 10] },
      );
      if (results.length > 0)
        map.fitBounds(
          L.latLngBounds(
            results.slice(0, 50).map((r) => L.latLng(r.lat, r.lng)),
          ),
          { padding: [25, 25], maxZoom: 15, animate: false },
        );

      // OSM requires a truthful referrer. Send only the site origin for tiles,
      // while keeping the application's no-referrer policy for other requests.
      setTileFailure(false);
      layer.current = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 18,
        referrerPolicy: "strict-origin",
        updateWhenIdle: true,
      })
        .on("tileerror", (event: import("leaflet").TileErrorEvent) => {
          if (disposed) return;
          event.tile.style.visibility = "hidden";
          setTileFailure(true);
        })
        .addTo(map);
      for (const r of results.slice(0, 50)) {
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
      if (signed && flags.publishing)
        map.on("click", (e) => locate([e.latlng.lat, e.latlng.lng]));
    });
    return () => {
      disposed = true;
      layer.current = null;
      map?.remove();
    };
  }, [results, signed, flags.publishing, rpc.e, rpc.w, rpc.n, rpc.s]);
  function fields(r?: Row) {
    const review = !!r && protectedIds.includes(r.id);
    return (
      <form action={submit}>
        <input type="hidden" name="back" value={back.toString()} />
        <input
          type="hidden"
          name="action"
          value={review ? "request" : "save"}
        />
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
        {review && (
          <>
            <input type="hidden" name="kind" value="correction" />
            <p>
              La ficha tiene evidencia. Moderación revisará el cambio. Si se
              acepta, se conservará la fecha de vencimiento y se pedirán nuevas
              señales.
            </p>
            <label>
              Motivo de la corrección
              <textarea
                name="explanation"
                required
                minLength={10}
                maxLength={500}
              />
            </label>
          </>
        )}
        <button>{review ? "Solicitar corrección" : "Guardar reporte"}</button>
      </form>
    );
  }
  return (
    <>
      <form
        key={back.toString()}
        className="filters"
        aria-label="Filtros de vivienda"
        action="/#resultados"
      >
        <label>
          Zona aproximada
          <select name="zone" defaultValue={zone}>
            {Object.entries(zones).map(([key, [title]]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Palabras del letrero
          <input
            type="search"
            name="q"
            maxLength={80}
            placeholder="Ej. balcón"
            defaultValue={rpc.keywords}
          />
        </label>
        <label>
          Desde MXN
          <input
            name="min"
            type="number"
            min="0"
            max="10000000"
            defaultValue={rpc.low_price ?? ""}
          />
        </label>
        <label>
          Hasta MXN
          <input
            name="max"
            type="number"
            min="0"
            max="10000000"
            defaultValue={rpc.high_price ?? ""}
          />
        </label>
        <label>
          Estado
          <select name="state" defaultValue={rpc.signal_filter || ""}>
            <option value="">Todos</option>
            {Object.entries(states).map(([key, [, title]]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <button>Buscar</button>
        <Link href="/">Limpiar filtros</Link>
      </form>
      {filters.invalid && (
        <p role="alert">
          Revisa el intervalo de precios. El mínimo debe ser menor o igual al
          máximo.
        </p>
      )}
      <a className="skip" href="#resultados">
        Omitir mapa
      </a>
      <div
        ref={ref}
        role="region"
        className="map"
        aria-label="Mapa de reportes en CDMX"
      />
      {tileFailure && (
        <p role="status" className="pilot-notice">
          El mapa base no está disponible por ahora. Los marcadores y la lista de
          avisos siguen disponibles.
          <button type="button" onClick={() => {
            setTileFailure(false);
            layer.current?.redraw();
          }}>Reintentar mapa</button>{" "} <a href="#resultados">Ver lista de avisos</a>.
        </p>
      )}
      {demo ? (
        <p>Los avisos de esta demostración son ficticios. Practica arriba sin crear una cuenta.</p>
      ) : signed && flags.publishing ? (
        <details id="crear-aviso" open={coords.length > 0}>
          <summary>＋ Crear un aviso · Reportar un letrero</summary>
          {fields()}
        </details>
      ) : (
        <p id="crear-aviso">
          {signed
            ? "Publicación pausada."
            : "Para colaborar necesitas una cuenta de Google habilitada."}
        </p>
      )}
      <h2 id="resultados" tabIndex={-1} aria-live="polite">
        {rows.length} reportes visibles · {zones[zone][0]}
      </h2>
      {!rows.length && !filters.invalid && (
        <p>
          Sin resultados en esta página. Prueba otra zona o amplía el
          presupuesto.
        </p>
      )}
      <nav aria-label="Páginas de resultados">
        {rpc.page_index > 0 && <a href={link(rpc.page_index - 1)}>Anterior</a>}
        {results.length > 50 && (
          <a href={link(rpc.page_index + 1)}>Siguiente</a>
        )}
      </nav>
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
              flags.publishing && (
                <details>
                  <summary>Editar</summary>
                  {fields(r)}
                </details>
              )
            ) : (
              <form action={submit}>
                <input type="hidden" name="back" value={back.toString()} />
                <input type="hidden" name="action" value="vote" />
                <input type="hidden" name="target" value={r.id} />
                {Object.entries({
                  confirm: "Sigue disponible",
                  possible: "Posible fraude",
                  inactive: "Inactivo",
                  fraud: "Reportar fraude",
                })
                  .filter(
                    ([k]) =>
                      r.mine === k ||
                      (k === "confirm"
                        ? flags.confirmations
                        : k === "inactive"
                          ? flags.inactivity
                          : true),
                  )
                  .map(([k, label]) => (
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
