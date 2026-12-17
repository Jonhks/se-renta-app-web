export const limits = {
  days: ["Vigencia en días", 1, 90],
  extended: ["Vigencia extendida", 1, 90],
  trusted: ["Puntos para extensión", 1, 10000],
  fraud: ["Alertas de fraude", 2, 100],
  inactive: ["Señales de inactividad", 2, 100],
  daily: ["Reportes por día", 1, 50],
  hourly: ["Señales por hora", 1, 120],
  witnesses: ["Testigos independientes", 2, 10],
  minimum_hours: ["Antigüedad mínima en horas", 1, 720],
  points: ["Puntos por aporte validado", 1, 5],
  bronze: ["Primera huella", 1, 100],
  silver: ["Guía de barrio", 2, 500],
  gold: ["Referente comunitario", 3, 1000],
} as const;
export const switches = {
  alerts: "Avisos internos",
  honors: "Reconocimientos públicos",
  publishing: "Publicar y editar",
  confirmations: "Confirmar disponibilidad",
  inactivity: "Avisar de inactividad",
};
export const zones = {
  cdmx: ["Toda la CDMX", -99.38, 19.04, -98.93, 19.61],
  centro: ["Centro Histórico", -99.155, 19.422, -99.12, 19.447],
  roma: ["Roma y Condesa", -99.188, 19.399, -99.148, 19.428],
  delvalle: ["Del Valle y Narvarte", -99.187, 19.356, -99.138, 19.404],
  coyoacan: ["Centro de Coyoacán", -99.181, 19.329, -99.144, 19.365],
  polanco: ["Polanco", -99.218, 19.421, -99.177, 19.45],
  lindavista: ["Lindavista", -99.15, 19.479, -99.112, 19.516],
  iztapalapa: ["Centro de Iztapalapa", -99.112, 19.345, -99.074, 19.375],
  santaFe: ["Santa Fe", -99.288, 19.348, -99.233, 19.39],
} as const;
export type Query = Record<string, string | undefined>;
export function search(q: Query) {
  const zone = Object.hasOwn(zones, q.zone || "")
    ? (q.zone as keyof typeof zones)
    : "cdmx";
  const [, w, s, e, n] = zones[zone];
  const amount = (v?: string) => (v && /^\d{1,8}$/.test(v) ? Number(v) : null);
  const low_price = amount(q.min),
    high_price = amount(q.max);
  return {
    zone,
    invalid: !!(
      (q.min && low_price === null) ||
      (q.max && high_price === null) ||
      (low_price !== null && high_price !== null && low_price > high_price)
    ),
    rpc: {
      w,
      s,
      e,
      n,
      low_price,
      high_price,
      signal_filter: q.state || null,
      keywords: (q.q || "").slice(0, 80),
      page_index: Math.min(10000, amount(q.page) ?? 0),
    },
  };
}
