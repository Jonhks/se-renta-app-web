import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
test("Roles, vigencia, autoría, moderación, reputación y rollback", async () => {
  const db = new PGlite({ extensions: { postgis } });
  const sql = async (q) => (await db.query(q)).rows;
  const one = async (q) => Object.values((await sql(q))[0])[0];
  await db.exec(`create role anon; create role authenticated;
create schema auth; create schema storage;
create table storage.buckets(id text,name text,public boolean);
create table auth.users(id uuid primary key,created_at timestamptz default now()-interval '7 days',raw_app_meta_data jsonb default '{}');
insert into auth.users select gen_random_uuid() from generate_series(1,6);
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select current_setting('test.jwt',true)::jsonb$$;`);
  for (const file of (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  }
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
  await login(4);
  const panel = () => one("select pilot_admin()");
  const adminData = await panel();
  assert.equal(adminData.stats.revoked, 1);
  assert.equal(adminData.stats.awards, 0);
  const latest = adminData.versions[0].version;
  await assert.rejects(
    sql(`select change_policy('{"services":true}','Prueba',${latest})`),
    /permitida/,
  );
  await assert.rejects(
    sql(`select change_policy('{"calculator":true}','Prueba',${latest})`),
    /permitida/,
  );
  await assert.rejects(
    sql(`select change_policy('{"unknown":1}','Prueba',${latest})`),
    /permitida/,
  );
  await assert.rejects(
    sql(`select change_policy('{"witnesses":1}','Prueba',${latest})`),
    /check constraint/,
  );
  const newVersion = await one(
    `select change_policy('{"points":3,"hourly":8,"bronze":2,"silver":3,"daily":2}','Cambiar piloto',${latest})`,
  );
  await assert.rejects(
    sql(`select change_policy('{}','Desactualizada',${latest})`),
    /desactualizada/,
  );
  await sql(`select manage_community('restore','${users[3]}','Rehabilitar')`);
  await login(3);
  await assert.rejects(sql("select pilot_admin()"), /Acceso/);
  await assert.rejects(
    sql("select * from local_services.categories"),
    /permission denied/,
  );
  await sql("select member_action('feedback','Observación de prueba')");
  await sql("select member_action('alias','Vecino3')");
  const report = await one(
    "select save_rental(19.42,-99.14,8000,'Centro balcón')",
  );
  const support = async (i, r) => {
    await login(i);
    await sql(`select cast_signal('${r}','confirm')`);
  };
  const verify = async (r, ref) => {
    await login(4);
    await sql(`select review_rental('${r}','${ref}',true)`);
  };
  await support(0, report);
  await support(1, report);
  await verify(report, "reference-200");
  const feedback = (await panel()).feedback[0].id;
  await sql(`select manage_community('close','${feedback}','Atendido')`);
  assert.equal((await panel()).stats.pending, 0);
  await login(3);
  const home = () => one("select community_home()");
  assert.equal((await home()).member.score, 3);
  assert.equal((await home()).member.awards.length, 2);
  assert.equal((await home()).board[0].honor_alias, "Vecino3");
  await assert.rejects(
    sql(`select save_rental(null,null,20000,null,'${report}')`),
    /denegada/,
  );
  const filter =
    "select * from find_rentals(-99.2,19.4,-99,19.5,7000,9000,'green','CENTRO',0)";
  assert.equal((await sql(filter)).length, 1);
  assert.equal((await sql(filter.replace("9000", "7500"))).length, 0);
  await login(4);
  const revoke = `select manage_community('revoke','${report}','Nueva evidencia caso 332')`;
  await sql(revoke);
  await sql(revoke);
  assert.equal((await panel()).stats.revoked, 2);
  await assert.rejects(verify(report, "reference-201"), /corroboración/);
  await login(3);
  assert.equal((await home()).member.score, 0);
  assert.equal((await home()).member.awards.length, 0);
  assert.equal((await home()).board, null);
  await sql("select member_action('seen')");
  assert.ok((await home()).inbox.every((n) => n.seen));
  const second = await one(create);
  await assert.rejects(sql(create), /diario/);
  await support(0, second);
  await support(1, second);
  await assert.rejects(verify(second, "reference-202"), /corroboración/);
  // 0 backed 3. A confirmation by 3 for 0 must not count towards reputation.
  await login(0);
  const reciprocal = await one(create);
  await support(3, reciprocal);
  await support(2, reciprocal);
  await assert.rejects(verify(reciprocal, "reference-203"), /corroboración/);
  await sql(
    `select manage_community('restrict','${users[1]}','Caso en revisión')`,
  );
  await login(1);
  await assert.rejects(sql(create), /restringida/);
  await login(4);
  await sql(
    `select change_policy('{}','Revertir cambios',${newVersion},${latest})`,
  );
  assert.equal((await panel()).versions[0].points, 1);
  await sql("reset role");
  assert.equal(
    await one("select count(*)::int from local_services.categories"),
    6,
  );
  await db.close();
});
