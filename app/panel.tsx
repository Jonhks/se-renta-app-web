import { PendingRequests, type Pending } from "./requests";
import { limits, switches } from "@/lib/policy";
import Link from "next/link";
import { submit } from "./actions";
type Version = Record<string, string | number | boolean> & { version: number };
type Case = { id: string; description: string; explanation: string };
type Report = {
  id: string;
  author: string;
  state: string;
  active: boolean;
  earned: boolean;
  revoked: boolean;
  eligible: number;
  witnesses: number;
  description: string;
  price: number;
  yes: number;
  bad: number;
  risk: number;
  gone: number;
  decision: string;
};
type Member = {
  id: string;
  honor_alias?: string;
  score: number;
  restricted: boolean;
  suspended: boolean;
  awards: string[];
};
type Feedback = {
  id: string;
  sender: string;
  message: string;
  handled_at?: string;
};
type Log = {
  id: number;
  recorded_at: string;
  actor: string;
  action: string;
  reason: string;
};
type Data = {
  stats: Record<string, number>;
  versions: Version[];
  members: Member[];
  feedback: Feedback[];
  reports: Report[];
  history: Log[];
};
const labels = {
  members: "Cuentas",
  active: "Visibles",
  pending: "Mensajes pendientes",
  awards: "Aportes reconocidos",
  revoked: "Revocaciones",
};
const status: Record<string, string> = {
  red: "En revisión",
  green: "Confirmaciones",
  black: "Sin consenso",
  gray: "Inactivo",
  yellow: "Posible fraude",
};
export default function Panel({
  admin,
  appeals,
  queue = [],
  page,
  term,
}: {
  admin: Data;
  appeals: Case[];
  queue?: Pending[];
  page: number;
  term: string;
}) {
  const cfg = admin.versions[0];
  const back = new URLSearchParams({
    desk: String(page),
    lookup: term,
  }).toString();
  const hidden = (action: string, id = "") => (
    <>
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="target" value={id} />
      <input type="hidden" name="back" value={back} />
    </>
  );
  const reason = (
    <label>
      Motivo o referencia privada
      <input name="reason" minLength={5} maxLength={250} required />
    </label>
  );
  const evidence = (
    <label>
      Referencia de evidencia privada
      <input required name="evidence" minLength={8} maxLength={200} />
    </label>
  );
  const link = (desk: number) =>
    "/?" + new URLSearchParams({ lookup: term, desk: String(desk) }) + "#admin";
  return (
    <section id="admin">
      <h2>Moderación y reglas</h2>
      <PendingRequests queue={queue} back={back} />
      <dl className="metrics">
        {Object.entries(labels).map(([k, label]) => (
          <div key={k}>
            <dt>{label}</dt>
            <dd>{admin.stats[k]}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>Reglas · versión {cfg.version}</summary>
        <p>
          La vigencia, los umbrales de estado y el valor de cada aporte se fijan
          al publicar. Los límites operativos y la visibilidad de insignias
          cambian al guardar. Los puntos ya ganados conservan su valor.
        </p>
        <form action={submit}>
          {hidden("config")}
          <input name="version" type="hidden" value={cfg.version} />
          {Object.entries(limits).map(([key, [label, min, max]]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                required
                name={key}
                min={min}
                max={max}
                defaultValue={Number(cfg[key])}
              />
            </label>
          ))}
          {Object.entries(switches).map(([key, label]) => (
            <label key={key}>
              <input
                name={key}
                type="checkbox"
                defaultChecked={cfg[key] === true}
              />{" "}
              {label}
            </label>
          ))}
          <p>
            Las alertas de riesgo y fraude siempre están disponibles. Servicios
            y calculadora legal bloqueados.
          </p>
          {reason}
          <button>Guardar nueva versión</button>
        </form>
        <form action={submit}>
          {hidden("config")}
          <input name="version" type="hidden" value={cfg.version} />
          <label>
            Restaurar reglas
            <select required name="restore" defaultValue="">
              <option disabled value="">
                Selecciona versión
              </option>
              {admin.versions.slice(1).map((v) => (
                <option key={v.version}>{v.version}</option>
              ))}
            </select>
          </label>
          {reason}
          <button>Restaurar como nueva versión</button>
        </form>
        {admin.versions.map((v) => (
          <details key={v.version}>
            <summary>Ver versión {v.version}</summary>
            {Object.entries({ ...limits, ...switches }).map(([k, label]) => (
              <p key={k}>
                {typeof label === "string" ? label : label[0]} ·{" "}
                {typeof v[k] === "boolean" ? (v[k] ? "Sí" : "No") : v[k]}
              </p>
            ))}
          </details>
        ))}
      </details>
      {appeals?.map((r) => (
        <form key={r.id} action={submit}>
          {hidden("resolve", r.id)}
          <p>
            Apelación · {r.description} · {r.explanation}
          </p>
          {evidence}
          <button name="decision" value="restore">
            Restituir reporte
          </button>
          <button name="decision" value="uphold">
            Mantener oculto
          </button>
        </form>
      ))}
      <form action="/#admin">
        <label>
          Buscar por identificador, alias o texto
          <input name="lookup" maxLength={80} defaultValue={term} />
        </label>
        <button>Buscar en el panel</button>
        <Link href="/#admin">Limpiar</Link>
      </form>
      <nav aria-label="Páginas del panel">
        {page > 0 && <a href={link(page - 1)}>Anterior</a>} Página {page + 1}{" "}
        {[admin.members, admin.reports, admin.feedback, admin.history].some(
          (a) => a?.length === 25,
        ) && <a href={link(page + 1)}>Siguiente</a>}
      </nav>
      <details>
        <summary>Reportes y reputación</summary>
        {admin.reports?.map((r) => (
          <article key={r.id}>
            <strong>
              {r.active ? status[r.state] : "Oculto"} ·{" "}
              {r.description || "Sin descripción"} ·{" "}
              {r.price ?? "Precio pendiente"}
            </strong>
            <p>
              Reporte {r.id} · Autor {r.author}
            </p>
            <p>
              {r.eligible} de {r.witnesses} testigos independientes requeridos ·{" "}
              {r.yes} confirmaciones · {r.bad} alertas de fraude · {r.risk} de
              riesgo · {r.gone} de inactividad
            </p>
            {r.revoked && <p>Reconocimiento revocado</p>}
            {r.active && (
              <form action={submit}>
                {hidden("review", r.id)}
                {evidence}
                {!r.earned && !r.revoked && (
                  <button
                    name="decision"
                    value="verify"
                    disabled={
                      r.eligible < r.witnesses || !!(r.bad + r.gone + r.risk)
                    }
                  >
                    Corroborar
                  </button>
                )}
                <button name="decision" value="hide">
                  Ocultar y retirar reconocimiento
                </button>
              </form>
            )}
            {r.earned && (
              <form action={submit}>
                {hidden("manage", r.id)}
                {reason}
                <button name="operation" value="revoke">
                  Revocar reconocimiento
                </button>
              </form>
            )}
          </article>
        )) ?? <p>Sin reportes</p>}
      </details>
      <details>
        <summary>Cuentas e insignias</summary>
        {admin.members?.map((m) => (
          <article key={m.id}>
            <strong>
              {m.honor_alias || "Cuenta privada"} ·{" "}
              {m.suspended
                ? "Suspendida"
                : m.restricted
                  ? "Restringida"
                  : "Activa"}
            </strong>
            <p>
              {m.id} · {m.score ?? 0} puntos · {m.awards?.join(" · ")}
            </p>
            <form action={submit}>
              {hidden("manage", m.id)}
              {reason}
              <button name="operation" value="restrict">
                Restringir aportes
              </button>
              <button name="operation" value="suspend">
                Suspender
              </button>
              <button name="operation" value="restore">
                Rehabilitar
              </button>
            </form>
          </article>
        )) ?? <p>Sin cuentas</p>}
      </details>
      <details>
        <summary>Comentarios</summary>
        {admin.feedback?.map((f) => (
          <article key={f.id}>
            <p>
              {f.sender} · {f.message}
            </p>
            <form action={submit}>
              {hidden("manage", f.id)}
              {reason}
              <button
                name="operation"
                value={f.handled_at ? "reopen" : "close"}
              >
                {f.handled_at ? "Reabrir" : "Marcar atendido"}
              </button>
            </form>
          </article>
        )) ?? <p>Sin comentarios</p>}
      </details>
      <details>
        <summary>Registro de actividad</summary>
        {admin.history?.map((h) => (
          <p key={h.id}>
            <time>{h.recorded_at}</time> · {h.actor} · {h.action} · {h.reason}
          </p>
        )) ?? <p>Sin actividad</p>}
      </details>
    </section>
  );
}
