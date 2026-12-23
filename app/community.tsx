import { submit } from "./actions";
type Board = { honor_alias: string; awards: string[] };
export type Community = {
  member?: Board & { score: number; contributions: number };
  restricted: boolean;
  honors: boolean;
  board: Board[];
  inbox: { message: string; seen: boolean; created_at: string }[];
  thresholds: number[];
  publishing: boolean;
  confirmations: boolean;
  inactivity: boolean;
};
export default function CommunityBox({
  info,
  signed,
}: {
  info: Community;
  signed: boolean;
}) {
  const member = info.member;
  const action = (op: string) => (
    <>
      <input type="hidden" name="action" value="member" />
      <input type="hidden" name="operation" value={op} />
    </>
  );
  return (
    <>
      {signed && (
        <details id="mi-comunidad" open={!member}>
          <summary>
            Mi comunidad · {member?.score ?? 0} puntos ·{" "}
            {info.inbox?.filter((n) => !n.seen).length ?? 0} avisos nuevos
          </summary>
          <p>
            {member?.contributions ?? 0} aportes corroborados.{" "}
            {member?.awards?.join(" · ") || "Todavía sin insignias."}
          </p>
          <p>
            Primera huella desde {info.thresholds[0]} puntos, Guía de barrio
            desde {info.thresholds[1]} y Referente comunitario desde{" "}
            {info.thresholds[2]}. Los puntos pueden retirarse si cambia la
            evidencia.
          </p>
          {info.inbox?.map((n, i) => (
            <p key={i}>
              {!n.seen && <strong>Nuevo · </strong>}
              {n.created_at.slice(0, 10)} · {n.message}
            </p>
          ))}
          {info.inbox?.some((n) => !n.seen) && (
            <form action={submit}>
              {action("seen")}
              <button>Marcar avisos como leídos</button>
            </form>
          )}
          {!member && <p>Completa tu perfil para participar. Puedes dejar el alias vacío para mantenerlo privado. Tu correo no se publica.</p>}
          <form action={submit}>
            {action("alias")}
            <label>
              Alias público opcional
              <input
                name="content"
                pattern="[a-zA-Z0-9_]{3,24}"
                maxLength={24}
                defaultValue={member?.honor_alias || ""}
              />
            </label>
            <p>
              Usa de 3 a 24 letras sin acentos, números o guion bajo. Deja el
              campo vacío para salir del reconocimiento público.
            </p>
            <button>{member ? "Guardar preferencia" : "Crear perfil"}</button>
          </form>
          <form action={submit}>
            {action("feedback")}
            <label>
              Comentario privado para moderación
              <textarea name="content" required minLength={5} maxLength={500} />
            </label>
            <button>Enviar comentario</button>
          </form>
        </details>
      )}
      {info.honors && info.board?.length > 0 && (
        <details>
          <summary>Reconocimientos de la comunidad</summary>
          {info.board.map((b) => (
            <p key={b.honor_alias}>
              <strong>{b.honor_alias}</strong> · {b.awards.join(" · ")}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
