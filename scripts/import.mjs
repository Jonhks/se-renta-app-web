import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
function check(ok) {
  if (!ok)
    throw Error("No se pudo reconciliar la copia. Transacción cancelada.");
}
export async function migrate(db, bytes, expected, commit = false) {
  check(hash(bytes) === expected);
  const { users, reports, votes } = JSON.parse(bytes);
  const ids = new Map(),
    targets = new Map(),
    seen = new Set();
  const stats = {
    users: users.length,
    reports: reports.length,
    votes: votes.length,
    counterMismatch: 0,
    excludedImages: 0,
    excludedPhones: 0,
    legacyScores: 0,
    sha256: expected,
  };
  const query = async (q, p = []) => (await db.query(q, p)).rows;
  await query("begin isolation level serializable");
  try {
    for (const u of users) {
      check(
        u.verified === true &&
          typeof u.suspended === "boolean" &&
          u.google &&
          u.uid &&
          !ids.has(u.uid),
      );
      const matches = await query(
        "select user_id from auth.identities where provider='google' and provider_id=$1 and identity_data->>'email_verified'='true'",
        [u.google],
      );
      check(matches.length === 1);
      const id = matches[0].user_id;
      check(!seen.has(id));
      seen.add(id);
      const rows = await query(
        `insert into community.profiles(id,firebase_uid,suspended) values($1,$2,$3)
on conflict(id) do update set firebase_uid=excluded.firebase_uid,suspended=community.profiles.suspended or excluded.suspended
where community.profiles.firebase_uid is null or community.profiles.firebase_uid=excluded.firebase_uid returning id`,
        [id, u.uid, u.suspended],
      );
      check(rows.length === 1);
      ids.set(u.uid, id);
      if (u.legacyScore) stats.legacyScores++;
    }
    for (const r of reports) {
      check(
        r.id &&
          !targets.has(r.id) &&
          ids.has(r.author) &&
          Number.isFinite(r.lat) &&
          Number.isFinite(r.lng) &&
          Math.abs(r.lat) <= 90 &&
          Math.abs(r.lng) <= 180 &&
          typeof r.active === "boolean",
      );
      check(
        !/[0-9][ .()+0-9-]{8,}[0-9]|@|https?:\/\//i.test(r.description ?? ""),
      );
      if (r.hasImage) stats.excludedImages++;
      if (r.hasPhone) stats.excludedPhones++;
      const args = [
        r.id,
        ids.get(r.author),
        r.price || null,
        r.description || null,
        r.created,
        r.expires,
        r.active,
        r.lng,
        r.lat,
      ];
      const point =
        "extensions.st_setsrid(extensions.st_makepoint(round($8::numeric,3),round($9::numeric,3)),4326)";
      if (
        !(
          await query(
            "select id from community.rental_reports where source_id=$1",
            [r.id],
          )
        ).length
      ) {
        await query(
          `with p as (insert into community.properties(point) values(${point}) returning id),
r as (insert into community.rental_reports(source_id,author,price,description,created_at,expires_at,active,property,version) select $1,$2,$3,$4,$5,$6,$7,id,1 from p returning id,created_at,price)
insert into community.price_history select id,created_at,price from r`,
          args,
        );
      }
      const rows = await query(
        `select r.id from community.rental_reports r join community.properties p on r.property=p.id where r.source_id=$1 and r.author=$2 and r.price is not distinct from $3::int and r.description is not distinct from $4::text and r.created_at=$5 and r.expires_at=$6 and r.active=$7 and extensions.st_equals(p.point,${point})`,
        args,
      );
      check(rows.length === 1);
      targets.set(r.id, {
        target: rows[0].id,
        author: r.author,
        counts: [0, 0, 0, 0],
        voters: new Set(),
      });
    }
    for (const v of votes) {
      const r = targets.get(v.report),
        i = ["confirm", "possible", "inactive", "fraud"].indexOf(v.kind);
      check(
        r &&
          ids.has(v.uid) &&
          r.author !== v.uid &&
          !r.voters.has(v.uid) &&
          i >= 0,
      );
      r.counts[i]++;
      r.voters.add(v.uid);
      const args = [r.target, ids.get(v.uid), v.kind, v.updated];
      await query(
        "insert into community.rental_votes values($1,$2,$3,$4) on conflict do nothing",
        args,
      );
      check(
        (
          await query(
            "select 1 from community.rental_votes where report=$1 and voter=$2 and kind=$3 and updated_at=$4",
            args,
          )
        ).length === 1,
      );
    }
    for (const r of reports) {
      const item = targets.get(r.id);
      if (JSON.stringify(item.counts) !== JSON.stringify(r.counts))
        stats.counterMismatch++;
      check(
        (
          await query(
            "select count(*)::int n from community.rental_votes where report=$1",
            [item.target],
          )
        )[0].n === item.voters.size,
      );
    }
    if (commit)
      check(
        !stats.counterMismatch &&
          !stats.excludedImages &&
          !stats.excludedPhones,
      );
    await query(commit ? "commit" : "rollback");
    return stats;
  } catch (e) {
    await query("rollback");
    throw e;
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , file, digest, mode] = process.argv;
  if (
    !file ||
    !resolve(file).startsWith("/tmp/") ||
    !process.env.PILOT_DB_PASSWORD
  )
    throw Error("Falta copia local o credencial local");
  const db = new pg.Client({
    host: "127.0.0.1",
    port: 54322,
    database: "postgres",
    user: "postgres",
    password: process.env.PILOT_DB_PASSWORD,
  });
  try {
    await db.connect();
    console.log(
      await migrate(
        db,
        await readFile(file),
        digest,
        mode === "--commit-local",
      ),
    );
  } catch {
    console.error(
      "Importación fallida. Revisar origen, identidades, integridad y permisos locales.",
    );
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
