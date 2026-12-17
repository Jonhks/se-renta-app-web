import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { migrate } from "../scripts/import.mjs";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
test("Copia local, verificación, idempotencia y rechazo de identidades no verificadas", async () => {
  const db = new PGlite({ extensions: { postgis } });
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
create table auth.users(id uuid primary key);create table storage.buckets(id text,name text,public boolean);
create table auth.identities(user_id uuid, provider text, provider_id text,identity_data jsonb);
insert into auth.identities select gen_random_uuid(),'google',id,'{"email_verified":true}'::jsonb from unnest(array['a','b']) id;
insert into auth.users select user_id from auth.identities;
create function auth.uid() returns uuid language sql as $$select null::uuid$$;`);
  await db.exec(
    await readFile("supabase/migrations/20261217000100_community.sql", "utf8"),
  );
  await db.exec(
    await readFile("supabase/migrations/20261217000200_review.sql", "utf8"),
  );
  await db.exec(
    await readFile("supabase/migrations/20261217000300_reopen.sql", "utf8"),
  );
  const created = "2026-12-01T00:00:00Z";
  const copy = {
    users: ["a", "b"].map((google) => ({
      google,
      uid: google + "1",
      verified: true,
      suspended: false,
      legacyScore: 77,
    })),
    reports: [
      {
        id: "r",
        author: "a1",
        lat: 19.41123,
        lng: -99.13265,
        price: "9500",
        created,
        expires: "2026-12-15T00:00:00Z",
        active: true,
        counts: [1, 0, 0, 0],
      },
    ],
    votes: [{ report: "r", uid: "b1", updated: created, kind: "confirm" }],
  };
  const run = (commit = false) => {
    const bytes = JSON.stringify(copy);
    return migrate(
      db,
      bytes,
      createHash("sha256").update(bytes).digest("hex"),
      commit,
    );
  };
  const count = async (table) =>
    (await db.query("select count(*)::int n from community." + table)).rows[0]
      .n;
  await assert.rejects(migrate(db, "{}", "bad"));
  assert.equal((await run()).legacyScores, 2);
  assert.equal(await count("profiles"), 0);
  copy.reports[0].counts = [5, 0, 0, 0];
  assert.equal((await run()).counterMismatch, 1);
  await assert.rejects(run(true));
  copy.reports[0].counts = [1, 0, 0, 0];
  await run(true);
  await run(true);
  for (const t of [
    "properties",
    "rental_reports",
    "rental_votes",
    "price_history",
  ])
    assert.equal(await count(t), 1);
  assert.equal(await count("reputation_events"), 0);
  copy.users[1].verified = false;
  await assert.rejects(run());
  await db.close();
});
