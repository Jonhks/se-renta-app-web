// Opt-in on a disposable local stack. Leaves labelled synthetic data for inspection.
import { local } from "../scripts/local.mjs";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import pg from "pg";
import assert from "node:assert/strict";

if (!process.argv.includes("--seed-local"))
  throw Error("Requiere --seed-local en Supabase local desechable");
const state = local();
const dbUrl = new URL(state.DB_URL);
assert.equal(dbUrl.host, "127.0.0.1:54322");
assert.equal(dbUrl.pathname, "/postgres");
const db = new pg.Client({
  host: "127.0.0.1",
  port: 54322,
  user: "postgres",
  database: "postgres",
  password: decodeURIComponent(dbUrl.password),
});
const origin = "http://127.0.0.1:" + (Number(process.env.APP_PORT) || 3001);
const id = randomUUID().slice(0, 8);
const title = "SIMULACIÓN CDMX " + id;
const auth = createClient(state.API_URL, state.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
const errors = [];
async function account(role) {
  const email = "sim-" + id + "-" + role + "@example.invalid",
    password = randomUUID() + randomUUID();
  const { data, error } = await auth.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.ifError(error);
  // Only the new synthetic identity: simulate Google eligibility and age, never OAuth itself.
  const uid = data.user.id;
  await db.query(
    `update auth.users set created_at=now()-interval '10 days',
 raw_app_meta_data=raw_app_meta_data||jsonb_build_object('provider','google','pilot',true,'role',$2::text)
 where id=$1 and email=$3`,
    [uid, role === "admin" ? "admin" : "user", email],
  );
  const jar = new Map();
  const client = createServerClient(state.API_URL, state.PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (changes) =>
        changes.forEach(({ name, value }) =>
          value ? jar.set(name, value) : jar.delete(name),
        ),
    },
  });
  assert.ifError(
    (await client.auth.signInWithPassword({ email, password })).error,
  );
  assert.ifError((await client.auth.refreshSession()).error);
  assert.equal((await client.auth.getUser()).data.user?.id, uid);
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  await page
    .context()
    .addCookies(
      [...jar].map(([name, value]) => ({ name, value, url: origin })),
    );
  await page.goto(origin);
  await page.getByRole("button", { name: "Salir", exact: true }).waitFor();
  assert.equal(await page.locator("#admin").count(), role === "admin" ? 1 : 0);
  return page;
}
async function save(page, button) {
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().startsWith(origin + "/"),
  );
  await button.click();
  assert.ok((await response).ok() || (await response).status() === 303);
  await page.waitForURL(
    (url) => url.searchParams.has("saved") || url.searchParams.has("error"),
  );
  assert.equal(new URL(page.url()).searchParams.get("error"), null);
  await page.goto(origin);
}
try {
  await db.connect();
  const author = await account("author");
  await author.getByLabel("Alias público opcional").fill("Demo_" + id);
  await save(author, author.getByText("Crear perfil", { exact: true }));
  assert.equal(
    await author.getByLabel("Alias público opcional").inputValue(),
    "Demo_" + id,
  );
  console.log("Registro local, sesión renovada y perfil persistente OK");
  const form = author.locator("#crear-aviso");
  await form.locator("summary").click();
  for (const [name, value] of Object.entries({
    lat: "19.415",
    lng: "-99.162",
    price: "9800",
    details: title,
  }))
    await form.locator('[name="' + name + '"]').fill(value);
  await save(author, form.getByText("Guardar reporte"));
  const row = author.locator("article").filter({ hasText: title });
  await row.getByText("Editar", { exact: true }).click();
  await row.locator('[name="price"]').fill("9900");
  await save(author, row.getByText("Guardar reporte"));
  await row.getByText(/9,900/).waitFor();
  console.log("Aviso creado y editado OK");
  for (const role of ["uno", "dos"]) {
    const voter = await account(role);
    const report = voter.locator("article").filter({ hasText: title });
    await save(voter, report.getByText("Sigue disponible", { exact: true }));
    await report.getByText(/Retirar · Sigue disponible/).waitFor();
    await voter.close();
  }
  await author.reload();
  await author.getByText(/Mi comunidad · 0 puntos/).waitFor();
  const admin = await account("admin");
  await admin.getByText("Reportes y reputación", { exact: true }).click();
  const record = admin.locator("#admin article").filter({ hasText: title });
  await record.locator('[name="evidence"]').fill("SIMULACION-" + id);
  await save(
    admin,
    record.getByRole("button", { name: "Corroborar", exact: true }),
  );
  await author.reload();
  await author.getByText(/Mi comunidad · 1 puntos?/).waitFor();
  assert.equal(
    (
      await db.query(
        "select count(*)::int n from community.reputation_events e join community.rental_reports r on r.id=e.report where r.description=$1",
        [title],
      )
    ).rows[0].n,
    1,
  );
  await author.getByText("Salir", { exact: true }).click();
  await author.getByText("Solo consulta").waitFor();
  await author.reload();
  assert.equal(await author.locator("#mi-comunidad").count(), 0);
  assert.deepEqual(errors, []);
  console.log(title, "Votos, moderación, reputación y cierre de sesión OK");
} finally {
  await browser.close();
  await db.end();
}
