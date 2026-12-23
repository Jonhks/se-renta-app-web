// Emit SQL only. No credentials, network, historical import or test fixtures.
import { readFile, readdir } from "node:fs/promises";
const folder = "supabase/migrations";
const files = (await readdir(folder)).filter((f) => f.endsWith(".sql")).sort();
if (files.length !== 8 || !files.at(-1).endsWith("_reconsideration.sql"))
  throw Error("Revisar el inventario de migraciones y RPC");
const parts = await Promise.all(
  [...files.map((f) => folder + "/" + f), "cloud/private.sql"].map((f) =>
    readFile(f, "utf8"),
  ),
);
console.log(`begin;
set local lock_timeout='5s';
do $$begin
 if exists(select from pg_namespace where nspname in ('community','local_services'))
 or exists(select from auth.users) or exists(select from storage.buckets)
 or exists(select from pg_tables where schemaname='public')
 then raise exception 'El proyecto requiere revisión antes de inicializar';end if;
end$$;`);
console.log(parts.join("\n"));
console.log(`do $$begin
 if exists(select from pg_proc where pronamespace='public'::regnamespace and prosecdef
 and has_function_privilege('anon',oid,'execute')
 and not (proname='rls_auto_enable' and prorettype='event_trigger'::regtype
 and exists(select 1 from pg_event_trigger e where e.evtfoid=pg_proc.oid and e.evtname='ensure_rls'))) or
 exists(select from pg_class where relnamespace in ('community'::regnamespace,'local_services'::regnamespace) and relkind='r' and not relrowsecurity)
 or not exists(select from storage.buckets where id='rental-evidence' and not public)
 then raise exception 'Revisión de privacidad fallida';end if;
end$$;
commit;`);
