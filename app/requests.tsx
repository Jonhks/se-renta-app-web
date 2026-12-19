import { submit } from "./actions";
const title = {
  credit: "Reconocimiento",
  correction: "Corrección de reporte",
  account: "Restricción de cuenta",
};
type Item = {
  id: string;
  category: keyof typeof title;
  report?: string;
  opened_at: string;
  accepted: boolean | null;
};
export type Pending = Item & {
  requester: string;
  explanation: string;
  previous_price?: number;
  previous_description?: string;
  description?: string;
  price?: number;
  prior_reason?: string;
};
export type Inbox = {
  can_appeal: boolean;
  credits?: { id: string; created_at: string; description?: string }[];
  mine?: Item[];
  queue?: Pending[];
  protected_reports?: string[];
};

function Request({ kind, id }: { kind: "credit" | "account"; id?: string }) {
  return (
    <form action={submit}>
      <input type="hidden" name="action" value="request" />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="target" value={id || ""} />
      <label>
        Motivo sin datos personales
        <textarea required name="explanation" minLength={10} maxLength={500} />
      </label>
      <button>
        {kind === "account"
          ? "Solicitar revisión de cuenta"
          : "Solicitar revisión de puntos"}
      </button>
    </form>
  );
}
export function MyRequests({ items }: { items: Inbox }) {
  if (!items.can_appeal && !items.mine?.length && !items.credits?.length)
    return null;
  return (
    <details
      id="solicitudes"
      open={items.can_appeal || !!items.credits?.length}
    >
      <summary>Mis solicitudes y revisiones</summary>
      {items.can_appeal && <Request kind="account" />}
      {items.credits?.map((c) => (
        <article key={c.id}>
          <h3>Reconocimiento retirado</h3>
          <p>
            {c.description} · {c.created_at.slice(0, 10)}
          </p>
          <p>
            Otra persona revisará los puntos. El anuncio conserva su estado.
          </p>
          <Request kind="credit" id={c.id} />
        </article>
      ))}
      {items.mine?.map((m) => (
        <p key={m.id}>
          {title[m.category]} · {m.opened_at.slice(0, 10)} ·{" "}
          <strong>
            {m.accepted === null
              ? "En revisión"
              : m.accepted
                ? "Aceptada"
                : "Rechazada"}
          </strong>
        </p>
      ))}
    </details>
  );
}
export function PendingRequests({
  queue,
  back,
}: {
  queue: Pending[];
  back: string;
}) {
  return (
    <details>
      <summary>Solicitudes de revisión · {queue.length}</summary>
      <p>
        Revisa el expediente antes de decidir. Si participaste en el caso, deja
        la resolución a otra persona.
      </p>
      {queue.map((q) => (
        <article key={q.id}>
          <h3>
            {title[q.category]} · {q.opened_at.slice(0, 10)}
          </h3>
          <p>Cuenta {q.requester}</p>
          {q.report && (
            <p>
              Reporte {q.report} · {q.previous_description} ·{" "}
              {q.previous_price ?? "Sin precio"}
            </p>
          )}
          {q.prior_reason && <p>Motivo previo · {q.prior_reason}</p>}
          {q.category === "correction" && (
            <p>
              Propuesta · {q.description} · {q.price ?? "Sin precio"}. Una
              corrección aceptada crea una ficha sin votos, con el vencimiento
              original.
            </p>
          )}
          <p>{q.explanation}</p>
          <form action={submit}>
            <input type="hidden" name="action" value="decide" />
            <input type="hidden" name="back" value={back} />
            <input type="hidden" name="target" value={q.id} />
            <label>
              Referencia privada de revisión
              <input name="evidence" minLength={8} maxLength={250} required />
            </label>
            <button name="decision" value="accept">
              Aceptar solicitud
            </button>
            <button name="decision" value="reject">
              Rechazar solicitud
            </button>
          </form>
        </article>
      ))}
    </details>
  );
}
