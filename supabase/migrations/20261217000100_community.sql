create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create schema community;
revoke all on schema community from public, anon, authenticated;
set search_path = community, extensions, pg_catalog;
create table profiles(
 id uuid primary key references auth.users, firebase_uid text unique,
 suspended boolean not null default false);
create table app_settings(
 version bigint generated always as identity primary key,
 days int not null check(days between 1 and 90),
 extended int not null check(extended between days and 90),
 fraud int not null check(fraud between 2 and 100),
 inactive int not null check(inactive between 2 and 100),
 trusted int not null check(trusted between 1 and 10000),
 services boolean not null default false check(not services),
 calculator boolean not null default false check(not calculator));
insert into app_settings(days,extended,fraud,inactive,trusted) values(14,20,3,2,20);
create table properties(id uuid primary key default gen_random_uuid(), point geometry(Point,4326) not null);
create index geo on properties using gist(point);
create table rental_reports(
 id uuid primary key default gen_random_uuid(), source_id text unique,
 property uuid not null references properties, author uuid not null references profiles,
 price integer check(price between 1 and 10000000), description text check(length(description)<=500),
 created_at timestamptz not null default now(), expires_at timestamptz not null,
 version bigint not null references app_settings, active boolean not null default true,
 check(price is not null or length(trim(coalesce(description,'')))>0), check(expires_at>created_at));
create type signal as enum('confirm','possible','inactive','fraud');
create table rental_votes(report uuid references rental_reports, voter uuid references profiles,
 kind signal, updated_at timestamptz not null default now(), primary key(report,voter));
create table price_history(report uuid references rental_reports, observed_at timestamptz default clock_timestamp(), price int);
create table moderation_cases(report uuid primary key references rental_reports, evidence text, reviewer uuid references profiles, decision text, appeal text);
create table reputation_events(report uuid primary key references rental_reports, beneficiary uuid not null references profiles,
 reviewer uuid not null references profiles, evidence text not null, awarded_at timestamptz default now(), check(beneficiary<>reviewer));
create table badges(owner_id uuid references profiles, badge text, primary key(owner_id,badge));
create table legal_rules(jurisdiction text, version int, source text not null, effective date, primary key(jurisdiction,version));
create table audit_logs(id bigint generated always as identity primary key, actor uuid references profiles, action text, reason text, recorded_at timestamptz default now());
create table notifications(id uuid primary key default gen_random_uuid(), recipient uuid references profiles, message text);
create table feedback(id uuid primary key default gen_random_uuid(), sender uuid references profiles, message text);
do $$declare t text; begin
 for t in select tablename from pg_tables where schemaname='community' loop
 execute format('alter table community.%I enable row level security',t);
 end loop;
end$$;
revoke all on all tables in schema community from public,anon,authenticated;
insert into storage.buckets(id,name,public) values('rental-evidence','rental-evidence',false);

create function community.actor(admin_only boolean default false) returns uuid language plpgsql as $$
declare u uuid:=auth.uid();
begin
 if u is null or coalesce(auth.jwt()->'app_metadata'->>'provider','') <> 'google'
 or (admin_only and coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin') then raise exception 'Acceso denegado'; end if;
 insert into profiles(id) values(u) on conflict do nothing;
 if (select suspended from profiles where id=u for update) then raise exception 'Cuenta suspendida'; end if;
 return u;
end$$;

create view states as
select r.*, c.yes,c.risk,c.bad,c.gone,
 case when c.bad>=s.fraud then 'red' when c.gone>=s.inactive then 'gray'
 when c.yes>greatest(c.risk,c.bad,c.gone) then 'green'
 when c.risk>greatest(c.yes,c.bad,c.gone) then 'yellow' else 'black' end as state
from rental_reports r join app_settings s using(version)
cross join lateral (select count(*) filter(where kind='confirm') yes,count(*) filter(where kind='possible') risk,
 count(*) filter(where kind='fraud') bad,count(*) filter(where kind='inactive') gone
 from rental_votes v join profiles p on v.voter=p.id where v.report=r.id and not p.suspended and v.voter<>r.author) c;

create function public.rental_map(w float8,s float8,e float8,n float8)
returns table(id uuid,lat float8,lng float8,price int,description text,created_at timestamptz,expires_at timestamptz,state text,mine text,owned boolean)
language sql stable security definer set search_path=pg_catalog,community,extensions as $$
 select r.id,round(st_y(p.point)::numeric,3)::float8,round(st_x(p.point)::numeric,3)::float8,r.price,r.description,r.created_at,r.expires_at,r.state,v.kind::text,r.author=auth.uid()
 from states r join properties p on p.id=r.property left join rental_votes v on v.report=r.id and v.voter=auth.uid()
 where r.active and r.expires_at>now() and r.state<>'red' and p.point && st_makeenvelope(w,s,e,n,4326)
 order by r.created_at desc limit 300
$$;

create function public.save_rental(lat float8,lng float8,amount int,details text,target uuid default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,community,extensions as $$
declare u uuid:=actor(); cfg app_settings; prop uuid; duration int;
begin
 if details ~ '[0-9][ .()+0-9-]{8,}[0-9]|@|https?://' then raise exception 'Evita datos de contacto'; end if;
 if target is null then
 if lat is null or lng is null or lat not between -90 and 90 or lng not between -180 and 180 then raise exception 'Ubicación inválida'; end if;
 if (select count(*) from rental_reports where author=u and created_at>now()-interval '1 day')>=10 then raise exception 'Límite diario'; end if;
 select * into cfg from app_settings order by version desc limit 1;
 duration:=case when (select count(*) from reputation_events where beneficiary=u)>=cfg.trusted then cfg.extended else cfg.days end;
 insert into properties(point) values(st_setsrid(st_makepoint(round(lng::numeric,3),round(lat::numeric,3)),4326)) returning id into prop;
 insert into rental_reports(property,author,price,description,expires_at,version)
 values(prop,u,amount,details,now()+make_interval(days=>duration),cfg.version) returning id into target;
 else
 update rental_reports set price=amount,description=details where id=target and author=u and active and expires_at>now();
 if not found then raise exception 'Edición denegada'; end if;
 insert into audit_logs(actor,action,reason) values(u,'edit',target::text);
 end if;
 insert into price_history values(target,clock_timestamp(),amount);
 return target;
end$$;

create function public.cast_signal(target uuid, choice text) returns void
language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=actor();
begin
 perform 1 from rental_reports where id=target and active and expires_at>now() and author<>u for update;
 if not found then raise exception 'Voto denegado'; end if;
 if choice is not null and (select state from states where id=target)='red' then raise exception 'En revisión'; end if;
 insert into rental_votes values(target,u,choice::signal,now())
 on conflict(report,voter) do update set kind=excluded.kind,updated_at=now();
 if (select state from states where id=target)='red' then
 insert into moderation_cases(report) values(target) on conflict do nothing;
 end if;
end$$;

create function public.review_rental(target uuid, evidence_ref text, approve boolean) returns void
language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=actor(true); r states;
begin
 perform 1 from rental_reports where id=target for update;
 select * into strict r from states where id=target;
 if u=r.author or length(trim(coalesce(evidence_ref,'')))<8 or approve is null
 or exists(select from rental_votes where report=target and voter=u) then raise exception 'Revisión inválida'; end if;
 if approve then
 if r.state<>'green' or r.yes<2 or r.bad>0 or r.risk>0 or not r.active or r.expires_at<=now() then raise exception 'Sin corroboración'; end if;
 insert into reputation_events values(target,r.author,u,evidence_ref,now()) on conflict do nothing;
 else
 update rental_reports set active=false where id=target;
 end if;
 insert into moderation_cases(report,evidence,reviewer,decision) values(target,evidence_ref,u,case when approve then 'verified' else 'hidden' end)
 on conflict(report) do update set evidence=excluded.evidence,reviewer=u,decision=excluded.decision;
 insert into audit_logs(actor,action,reason) values(u,'review '||target||' '||approve,evidence_ref);
end$$;

create function public.configure_rentals(d int,x int,f int,i int,t int,reason text,restore bigint default null)
returns bigint language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=actor(true); v bigint;
begin
 if length(trim(coalesce(reason,'')))<5 then raise exception 'Motivo requerido'; end if;
 if restore is not null then select days,extended,fraud,inactive,trusted into strict d,x,f,i,t from app_settings where version=restore; end if;
 insert into app_settings(days,extended,fraud,inactive,trusted) values(d,x,f,i,t) returning version into v;
 insert into audit_logs(actor,action,reason) values(u,'config '||v||coalesce(' restore '||restore,''),reason);
 return v;
end$$;
create function public.rental_admin() returns jsonb language plpgsql security definer set search_path=pg_catalog,community as $$
begin
 perform actor(true);
 return jsonb_build_object('versions',(select jsonb_agg(a order by version desc) from app_settings a),
 'reports',(select jsonb_agg(q) from (select id,state,yes,bad,risk,gone,description from states where active order by created_at desc limit 100) q),
 'history',(select jsonb_agg(q) from (select * from audit_logs order by id desc limit 100) q));
end$$;
do $$declare fn regprocedure; begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('save_rental','cast_signal','review_rental','configure_rentals','rental_admin','rental_map') loop
 execute format('revoke all on function %s from public, anon, authenticated',fn);
 execute format('grant execute on function %s to authenticated',fn);
 end loop;
end$$;
grant execute on function public.rental_map to anon;
reset search_path;
