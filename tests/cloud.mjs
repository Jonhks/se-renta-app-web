import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
test("Lote privado completo sobre base vacía con dobles de Auth y Storage", async () => {
  const db = new PGlite({ extensions: { postgis } });
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
create table storage.buckets(id text,name text,public boolean);
create table storage.objects(bucket_id text,name text);
create table auth.users(id uuid primary key,created_at timestamptz,raw_app_meta_data jsonb,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz);
create function auth.jwt() returns jsonb language sql as $$select current_setting('request.jwt.claims',true)::jsonb$$;
create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;`);
    const bundle = execFileSync(
      process.execPath,
      ["scripts/cloud-bundle.mjs"],
      { encoding: "utf8" },
    );
    await db.exec(bundle);
    await db.exec(
      "begin;" + (await readFile("tests/private.sql", "utf8")) + "rollback;",
    );
    assert.equal(
      (await db.query("select count(*)::int n from community.rental_reports"))
        .rows[0].n,
      0,
    );
  } finally {
    await db.close();
  }
});
