import { pilot } from "@/lib/pilot";
import { login, logout, submit } from "./actions";
import Atlas from "./atlas";
import { cookies } from "next/headers";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  await cookies();
  const query = await searchParams;
  const db = await pilot(true);
  const map = await db?.rpc("rental_map", {
    w: -99.38,
    s: 19.04,
    e: -98.93,
    n: 19.61,
  });
  const user = db ? (await db.auth.getUser()).data.user : null;
  const admin =
    user?.app_metadata.role === "admin"
      ? (await db?.rpc("rental_admin"))?.data
      : null;
  const cases = user ? (await db?.rpc("my_reviews"))?.data : null;
  const appeals = admin ? (await db?.rpc("open_appeals"))?.data : null;
  return (
    <main>
      <header>
        <strong>⌂ Se Renta</strong>
        <span>CDMX · Piloto local</span>
        {user ? (
          <form action={logout}>
            <button>Salir</button>
          </form>
        ) : process.env.PILOT_GOOGLE_ENABLED && db ? (
          <form action={login}>
            <button>Entrar con Google</button>
          </form>
        ) : (
          <span>Solo consulta</span>
        )}
      </header>
      <h1>Rentas vistas por vecinos</h1>
      <p>
        Ubicaciones aproximadas. Confirma los datos en persona y evita
        anticipos.
      </p>
      {query.error && (
        <p role="alert">
          {query.error === "auth"
            ? "No se pudo iniciar sesión."
            : "Cambio rechazado. Revisa los datos, permisos y vigencia."}
        </p>
      )}
      {query.saved && <p role="status">Cambio guardado.</p>}
      {!map || map.error ? (
        <p role="alert">Mapa sin conexión a Supabase local.</p>
      ) : (
        <Atlas rows={map.data} signed={!!user} />
      )}
      {cases?.map(
        (r: { id: string; description: string; pending: boolean }) => (
          <section key={r.id}>
            <h2>Reporte en revisión</h2>
            <p>{r.description}</p>
            {r.pending ? (
              <p>Apelación recibida</p>
            ) : (
              <form action={submit}>
                <input type="hidden" name="action" value="appeal" />
                <input type="hidden" name="target" value={r.id} />
                <label>
                  Contexto sin datos personales
                  <input
                    required
                    name="explanation"
                    minLength={10}
                    maxLength={500}
                  />
                </label>
                <button>Solicitar revisión</button>
              </form>
            )}
          </section>
        ),
      )}
      {admin && (
        <section>
          <h2>Moderación y reglas</h2>
          {appeals?.map(
            (r: { id: string; description: string; explanation: string }) => (
              <form key={r.id} action={submit}>
                <p>
                  Apelación · {r.description} · {r.explanation}
                </p>
                <input type="hidden" name="action" value="resolve" />
                <input type="hidden" name="target" value={r.id} />
                <label>
                  Referencia de revisión independiente
                  <input
                    required
                    name="evidence"
                    minLength={8}
                    maxLength={250}
                  />
                </label>
                <button name="decision" value="restore">
                  Restituir
                </button>
                <button name="decision" value="uphold">
                  Mantener oculto
                </button>
              </form>
            ),
          )}
          <form action={submit}>
            <input type="hidden" name="action" value="config" />
            {Object.entries({
              days: "Días",
              extended: "Máximo",
              fraud: "Fraude",
              inactive: "Inactividad",
              trusted: "Reputación",
            }).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  name={key}
                  type="number"
                  required
                  defaultValue={admin.versions[0][key]}
                />
              </label>
            ))}
            <label>
              Restaurar versión
              <select name="restore">
                <option value="">Usar campos anteriores</option>
                {admin.versions.map((v: { version: number }) => (
                  <option key={v.version}>{v.version}</option>
                ))}
              </select>
            </label>
            <label>
              Motivo
              <input name="reason" minLength={5} required />
            </label>
            <button>Crear versión</button>
          </form>
          {admin.reports?.map(
            (r: {
              id: string;
              description: string;
              state: string;
              yes: number;
              bad: number;
            }) => (
              <form key={r.id} action={submit}>
                <p>
                  {r.description} · {r.state} · {r.yes} confirmaciones · {r.bad}{" "}
                  alertas de fraude
                </p>
                <input type="hidden" name="action" value="review" />
                <input type="hidden" name="target" value={r.id} />
                <label>
                  Referencia de evidencia privada
                  <input required minLength={8} name="evidence" />
                </label>
                <button name="decision" value="verify">
                  Corroborar
                </button>
                <button name="decision" value="hide">
                  Ocultar
                </button>
              </form>
            ),
          )}
          <details>
            <summary>Historial y versiones</summary>
            <pre>
              {JSON.stringify([admin.history, admin.versions], null, 2)}
            </pre>
          </details>
        </section>
      )}
      <footer>La reputación se gana, no se compra.</footer>
    </main>
  );
}
