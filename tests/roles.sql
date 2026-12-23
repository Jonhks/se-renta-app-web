-- Run against the isolated Supabase CLI database only. No persistent fixtures.
begin;
insert into auth.users(id,created_at) select ('00000000-0000-4000-8000-00000000000'||i)::uuid,now()-interval '7 days' from generate_series(1,4)i;
set local role anon;
do $$begin
 perform * from public.rental_map(-100,18,-98,21);
 begin
 perform public.save_rental(19.42,-99.12,12345,null);
 raise exception 'Anonymous write';
 exception when insufficient_privilege then null;end;
end$$;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000001","app_metadata":{"provider":"google"}}';
select public.save_rental(19.42,-99.12,12345,'Prueba local') as target \gset
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000002","app_metadata":{"provider":"google"}}';
select public.cast_signal(:'target','confirm');
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000003","app_metadata":{"provider":"google"}}';
select public.cast_signal(:'target','confirm');
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000004","app_metadata":{"provider":"google","role":"admin"}}';
select public.review_rental(:'target','synthetic-test',true);
select public.review_rental(:'target','synthetic-test',true);
reset role;
select 1/(count(*)=1)::int from community.reputation_events where report=:'target';
select 1/(count(*)=1)::int from storage.buckets where id='rental-evidence' and not public;
rollback;
