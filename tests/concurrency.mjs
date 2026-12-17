// Integration test. Local CLI only. No fixture or new setting survives.
import { local } from "../scripts/local.mjs";
import pg from "pg";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
test("Las escrituras concurrentes esperan al primer revisor y liberan el bloqueo al revertir", async () => {
  const url = new URL(local().DB_URL);
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "54322" ||
    url.pathname !== "/postgres"
  )
    throw Error("Solo se admite la base local");
  const clients = Array.from(
    { length: 3 },
    () =>
      new pg.Client({
        host: "127.0.0.1",
        port: 54322,
        database: "postgres",
        user: "postgres",
        password: decodeURIComponent(url.password),
        statement_timeout: 8000,
      }),
  );
  const [a, b, observer] = clients;
  try {
    await Promise.all(clients.map((c) => c.connect()));
    for (const c of [a, b]) {
      const id = randomUUID();
      await c.query("begin");
      await c.query("insert into auth.users(id,created_at) values($1,now())", [
        id,
      ]);
      await c.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({
          sub: id,
          app_metadata: { provider: "google", role: "admin" },
        }),
      ]);
      await c.query("set local role authenticated");
    }
    const op =
      "select configure_rentals(14,20,3,2,20,'Prueba de concurrencia')";
    await a.query(op);
    const pending = b.query(op);
    let blocked = false;
    for (let i = 0; i < 50 && !blocked; i++) {
      const { rows } = await observer.query(
        "select $1::integer=any(pg_blocking_pids($2)) as waiting",
        [a.processID, b.processID],
      );
      blocked = rows[0].waiting;
      if (!blocked) await new Promise((done) => setTimeout(done, 20));
    }
    await a.query("rollback");
    assert.equal((await pending).rowCount, 1);
    assert.ok(
      blocked,
      "La segunda escritura no esperó al bloqueo de la primera",
    );
    await b.query("rollback");
  } finally {
    await Promise.all(clients.map((c) => c.end()));
  }
});
