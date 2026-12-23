-- Supabase local. Synthetic rows are never committed.
begin;
set local statement_timeout='20s';
insert into auth.users(id,created_at) values(gen_random_uuid(),now()) returning id as owner \gset
insert into community.profiles(id) values(:'owner');
with locations as (
 insert into community.properties(point)
 select extensions.st_setsrid(extensions.st_makepoint(-99.18+(i%40)*0.001,19.40+(i/40)*0.001),4326)
 from generate_series(1,2000)i returning id
)
insert into community.rental_reports(property,author,price,description,expires_at,version)
 select id,:'owner',8000,'Muestra temporal fase dos',now()+interval '1 day',1 from locations;
set local role anon;
select 1/(count(*)=51)::int from public.find_rentals(-99.3,19.3,-99,19.6,7000,9000,'black','Muestra temporal fase dos',0);
explain (analyze,buffers,summary) select * from public.find_rentals(-99.3,19.3,-99,19.6,7000,9000,'black','Muestra temporal fase dos',0);
rollback;
