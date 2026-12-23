import { invitedUser } from "@/lib/access";
import Demo from "./demo";
import { hosted,publicDemo } from "@/lib/runtime";
import { MyRequests } from "./requests";
import { google } from "@/lib/runtime";
import Panel from "./panel";
import CommunityBox from "./community";
import { search, type Query } from "@/lib/policy";
import { pilot } from "@/lib/pilot";
import { login, logout, submit } from "./actions";
import Atlas from "./atlas";
import { cookies } from "next/headers";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  await cookies();
  const params = await searchParams;
  const query = Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, typeof v === "string" ? v : ""]),
  );
  const filters = search(query);
  const db = await pilot(true);
  const [localMap, localProfile, session] = await Promise.all([
    hosted ? null : db?.rpc("find_rentals", filters.rpc),
    hosted ? null : db?.rpc("community_home"),
    db?.auth.getUser(),
  ]);
  const user = session?.data.user;
  const invited = !hosted || invitedUser(user);
  const [map, profile] =
    hosted && invited
      ? await Promise.all([
          db?.rpc("find_rentals", filters.rpc),
          db?.rpc("community_home"),
        ])
      : [localMap, localProfile];
  const info = profile?.data;
  const desk = Math.max(0, Math.min(100000, parseInt(query.desk, 10) || 0));
  const term = (query.lookup || "").slice(0, 80);
  const admin =
    invited && user?.app_metadata.role === "admin"
      ? (await db?.rpc("pilot_admin", { page_index: desk, search_term: term }))
          ?.data
      : null;
  const [casesReply, inbox] = invited && user
    ? await Promise.all([db?.rpc("my_reviews"), db?.rpc("review_inbox")])
    : [];
  const cases = casesReply?.data;
  const items = inbox?.data;
  const appeals = admin ? (await db?.rpc("open_appeals"))?.data : null;
  return (
    <main>
      <a className="skip" href="#resultados">
        Saltar a los resultados
      </a>
      <header>
        <strong>⌂ Se Renta</strong>
        <span>CDMX · {publicDemo?"Demostración":"Piloto privado"}</span>
        {admin && <a href="#admin">Administrar</a>}
        {publicDemo ? <a href="#crear-aviso">Probar aviso</a> : user ? (
          <form action={logout}>
            <button>Salir</button>
          </form>
        ) : google && db ? (
          <form action={login}>
            <button>Registrarme o entrar con Google</button>
          </form>
        ) : (
          <span>{hosted ? "Acceso en preparación" : "Solo consulta"}</span>
        )}
      </header>
      <h1>Verifica antes de rentar.</h1>
      <p>
        De la comunidad, para la comunidad. Comparte observaciones y señales de riesgo para ayudar a prevenir fraudes. Las ubicaciones son aproximadas: confirma los datos en persona antes de entregar dinero.
      </p>
      <p className="pilot-notice">
        <strong>
          Entorno de prueba · Los reportes simulados no son ofertas reales.
        </strong>
      </p>
      {query.error && (
        <p role="alert">
          {query.error === "invite" ? "Necesitas una invitación vigente y una cuenta de Google confirmada." : query.error === "auth"
            ? "No se pudo iniciar sesión."
            : "Cambio rechazado. Revisa los datos, permisos y vigencia."}
        </p>
      )}
      {query.saved && <p role="status">Cambio guardado.</p>}
      {info && <CommunityBox info={info} signed={!!user && !info.restricted} />}
      {info?.restricted && (
        <p role="status">
          Tu cuenta tiene restricciones. Consulta el estado de tus solicitudes.
        </p>
      )}
      {items && <MyRequests items={items} />}
      {inbox?.error && (
        <p role="alert">No se pudieron cargar tus solicitudes.</p>
      )}
      {publicDemo ? <Demo filters={filters} today={new Date().getTime()}/> : !invited ? (
        <section className="invite-card" aria-labelledby="invite-title">
          <h2 id="invite-title">Acceso solo por invitación</h2>
          <p id="crear-aviso" role="status">{google ? "Inicia sesión con la cuenta autorizada." : "Estamos preparando el inicio de sesión del piloto. El mapa se habilitará para cuentas invitadas."}</p>
        </section>
      ) : !map || map.error || !info ? (
        <p role="alert">
          No pudimos cargar el mapa. Comprueba tu conexión e inténtalo de nuevo.
        </p>
      ) : (
        <Atlas
          protectedIds={items?.protected_reports ?? []}
          rows={filters.invalid ? [] : map.data}
          signed={!!user && !info.restricted}
          filters={filters}
          flags={{
            publishing: info.publishing,
            confirmations: info.confirmations,
            inactivity: info.inactivity,
          }}
        />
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
        <Panel
          queue={items?.queue ?? []}
          admin={admin}
          appeals={appeals}
          page={desk}
          term={term}
        />
      )}
      <footer><a href={process.env.NEXT_PUBLIC_LANDING_URL || "https://se-renta-landing.vercel.app"}>Conoce Se Renta</a> · De la comunidad, para la comunidad. La reputación se gana, no se compra.</footer>
    </main>
  );
}
