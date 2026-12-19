-- Apply in the SAME transaction as the eight initial migrations, on an empty pilot only.
-- Keep local public-map fixtures separate. Never expose the community schema via PostgREST.
create function community.require_invite() returns void language plpgsql security definer
set search_path=pg_catalog,community,pg_temp as $$
begin
 if not exists(select from auth.users u where u.id=auth.uid()
   and u.raw_app_meta_data->'pilot'='true'::jsonb
   and u.raw_app_meta_data->>'provider'='google'
   and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<now())
   and u.deleted_at is null
   and (coalesce(auth.jwt()->'app_metadata'->>'role','')<>'admin'
        or u.raw_app_meta_data->>'role'='admin'))
 or (auth.jwt()->'app_metadata'->'pilot') is distinct from 'true'::jsonb
 or (auth.jwt()->'app_metadata'->>'provider') is distinct from 'google'
 then raise exception 'Invitación requerida' using errcode='42501'; end if;
end$$;
do $$
declare p record; args text; invocation text; total int:=0;
begin
 for p in select oid,proname,pronargs,proretset,prorettype,pg_get_function_arguments(oid) as params,
 pg_get_function_result(oid) as result from pg_proc
 where pronamespace='public'::regnamespace and prosecdef and proname in
 ('rental_map','find_rentals','community_home','save_rental','cast_signal','review_rental','configure_rentals','rental_admin',
 'my_reviews','appeal_rental','open_appeals','resolve_appeal','change_policy','manage_community','member_action','pilot_admin',
 'review_inbox','request_review','decide_review')
 loop
 total:=total+1;
 execute format('alter function %s set schema community',p.oid::regprocedure);
 execute format('revoke all on function %s from public,anon,authenticated',p.oid::regprocedure);
 select coalesce(string_agg('$'||i,',' order by i),'') into args from generate_series(1,p.pronargs)i;
 invocation:=case when p.proretset then 'return query select * from ' when p.prorettype='void'::regtype then 'perform ' else 'return ' end;
 execute format('create function public.%I(%s) returns %s language plpgsql security definer set search_path=pg_catalog,community,extensions,pg_temp as %L',
 p.proname,p.params,p.result,'begin perform community.require_invite(); '||invocation||format('community.%I(%s); end',p.proname,args));
 execute format('revoke all on function public.%I from public,anon,authenticated',p.proname);
 execute format('grant execute on function public.%I to authenticated',p.proname);
 end loop;
 if total<>19 then raise exception 'Revisar inventario de RPC antes de continuar';end if;
end$$;
notify pgrst,'reload schema';
