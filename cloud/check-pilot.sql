-- Read-only. Run before and after advisors.sql. No user data in output.
-- Expect 19 guarded RPCs, zero anonymous grants, 19 authenticated grants.
select count(*) as guarded,
 count(*) filter(where has_function_privilege('anon',oid,'EXECUTE')) as anonymous_grants,
 count(*) filter(where has_function_privilege('authenticated',oid,'EXECUTE')) as member_grants
from pg_proc where pronamespace='public'::regnamespace and prosecdef
 and prosrc like '%community.require_invite()%';

-- Expect no rows. Investigate any direct table privileges or missing RLS.
select oid::regclass as relation, relrowsecurity
from pg_class where relnamespace in ('community'::regnamespace,'local_services'::regnamespace)
 and relkind in ('r','p') and (not relrowsecurity or
 has_table_privilege('anon',oid,'select,insert,update,delete') or
 has_table_privilege('authenticated',oid,'select,insert,update,delete'));

select exists(select from storage.buckets where id='rental-evidence' and public is false) as evidence_private,
 exists(select from pg_constraint where conrelid='community.price_history'::regclass and contype='p') as history_pk;

-- Expect no rows after delta. Ignore partial and invalid indexes.
select oid::regprocedure as unpinned from pg_proc
where pronamespace='community'::regnamespace and prokind='f'
 and not exists(select from unnest(proconfig) setting where setting like 'search_path=%');
select c.conrelid::regclass as relation,c.conname as missing_fk_index
from pg_constraint c where c.contype='f'
 and c.connamespace in ('community'::regnamespace,'local_services'::regnamespace)
 and not exists(select from pg_index i where i.indrelid=c.conrelid and i.indisvalid
 and i.indpred is null and i.indnkeyatts>=cardinality(c.conkey)
 and (i.indkey::smallint[])[0:cardinality(c.conkey)-1] @> c.conkey)
order by 1,2;
