import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
test("Roles, vigencia, autoría, moderación, reputación y rollback", async () => {
  const db = new PGlite({ extensions: { postgis } });
  const sql = async (q) => (await db.query(q)).rows;
  const one = async (q) => Object.values((await sql(q))[0])[0];
  await db.exec(`create role anon; create role authenticated;
create schema auth; create schema storage;
create table storage.buckets(id text,name text,public boolean);
create table auth.users(id uuid primary key);
insert into auth.users select gen_random_uuid() from generate_series(1,6);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select current_setting('test.jwt',true)::jsonb$$;`);
  await db.exec(
    await readFile("supabase/migrations/20261217000100_community.sql", "utf8"),
  );
  await db.exec(
    await readFile("supabase/migrations/20261217000200_review.sql", "utf8"),
  );
  await db.exec(
    await readFile("supabase/migrations/20261217000300_reopen.sql", "utf8"),
  );
  const users = (await sql("select id from auth.users")).map((r) => r.id);
  const login = async (i) =>
    db.exec(
      `reset role; set test.uid='${users[i]}'; set test.jwt='{"app_metadata":{"provider":"google","role":"${i >= 4 ? "admin" : "user"}"}}'; set role authenticated`,
    );
  const map = "select * from rental_map(-100,18,-98,21)";
  await sql("set role anon");
  assert.deepEqual(await sql(map), []);
  const create = "select save_rental(19.4,-99.1,9000,'Letrero')";
  await assert.rejects(sql(create), /permission denied/);
  await login(0);
  await assert.rejects(
    sql("update community.profiles set suspended=false"),
    /permission denied/,
  );
  const id = await one(create);
  const vote = (k) =>
    sql(`select cast_signal('${id}',${k ? "'" + k + "'" : "null"})`);
  await assert.rejects(vote("confirm"), /denegado/);
  const config = "select configure_rentals(10,15,4,3,10,'Piloto')";
  await assert.rejects(sql(config), /Acceso/);
  await login(1);
  await assert.rejects(
    sql(`select save_rental(0,0,10,null,'${id}')`),
    /denegada/,
  );
  await vote("possible");
  assert.equal((await sql(map))[0].state, "yellow");
  await vote(null);
  assert.equal((await sql(map))[0].state, "black");
  await vote("confirm");
  await vote("confirm");
  await login(5);
  const review = `select review_rental('${id}','case-12345',true)`;
  await assert.rejects(sql(review), /corroboración/);
  await login(2);
  await vote("confirm");
  await login(5);
  await sql(review);
  await sql(review);
  await assert.rejects(
    sql(config.replace("10,15", "20,15")),
    /check constraint/,
  );
  await sql(config);
  await sql("select configure_rentals(null,null,null,null,null,'Revertir',1)");
  assert.equal((await one("select rental_admin()")).versions[0].days, 14);
  await sql("reset role");
  assert.equal(
    await one("select count(*)::int from community.reputation_events"),
    1,
  );
  for (const i of [1, 2]) {
    await login(i);
    await vote("inactive");
  }
  assert.equal((await sql(map))[0].state, "gray");
  for (const i of [1, 2, 3]) {
    await login(i);
    await vote("fraud");
  }
  assert.deepEqual(await sql(map), []);
  await sql("reset role");
  assert.equal(await one("select state from community.states"), "red");
  await login(1);
  const appeal = `select appeal_rental('${id}','Solicito revisión independiente')`;
  await assert.rejects(sql(appeal), /denegada/);
  await login(0);
  await sql(appeal);
  await assert.rejects(sql(appeal), /denegada/);
  await login(5);
  assert.equal((await sql("select * from open_appeals()")).length, 1);
  await assert.rejects(
    sql(`select resolve_appeal('${id}',true,'case-12456')`),
    /otra persona/,
  );
  await login(4);
  await sql(`select resolve_appeal('${id}',true,'case-12456')`);
  assert.equal((await sql(map))[0].state, "black");
  await sql("reset role");
  await sql(
    `update community.profiles set suspended=true where id='${users[3]}'`,
  );
  await login(3);
  await assert.rejects(vote(null), /suspendida/);
  await sql("reset role");
  await sql(
    "update community.rental_reports set created_at=now()-interval '15 days',expires_at=now()-interval '1 day'",
  );
  assert.deepEqual(await sql(map), []);
  await db.close();
});
