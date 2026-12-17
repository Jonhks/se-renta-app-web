-- Deliberately outside API schemas. No provider, contact or storage access in the housing pilot.
create schema local_services;
revoke all on schema local_services from public,anon,authenticated;
set search_path=local_services,pg_catalog;
create table categories(code text primary key,label text unique not null,priority smallint not null);
insert into categories values ('moving','Mudanzas',1),('freight','Fletes',2),('plumbing','Plomería',3),('electricity','Electricidad',4),('carpentry','Carpintería',5),('painting','Pintura',6);
create table providers(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references community.profiles,
 display_name text not null check(length(trim(display_name)) between 2 and 80),
 consent_at timestamptz,withdrawn_at timestamptz, contact_consent_at timestamptz,contact_ref uuid,
 status text not null default 'draft' check(status in ('draft','review','approved','blocked')),
 check(contact_ref is null or contact_consent_at is not null),
 check(status<>'approved' or (consent_at is not null and withdrawn_at is null)),
 unique(id,owner_id));
create table coverage(provider uuid references providers,category text references categories,zone text check(length(zone) between 2 and 80),
 primary key(provider,category,zone));
create table moving_options(provider uuid primary key references providers,vehicle text not null,capacity_kg int check(capacity_kg>0),
 stairs boolean not null default false,packing boolean not null default false,helpers int check(helpers between 0 and 20));
create table reviews(id uuid primary key default gen_random_uuid(),provider uuid not null,owner_id uuid not null,
 foreign key(provider,owner_id) references providers(id,owner_id),author uuid not null references community.profiles,
 experience_date date not null,stars smallint not null check(stars between 1 and 5),body text not null check(length(trim(body)) between 15 and 1000),
 private_evidence uuid,provider_reply text check(length(provider_reply)<=1000),check(author<>owner_id),
 unique(provider,author,experience_date));
create table moderation(review uuid primary key references reviews,reviewer uuid not null references community.profiles,
 decision text not null check(decision in ('verified','rejected','appealed')),reason text not null,reviewed_at timestamptz default now());
create view provider_scores as select provider,count(*) as experiences,round(avg(stars),2) as rating
 from reviews r join moderation m on m.review=r.id where decision='verified' and reviewer not in (r.author,r.owner_id) group by provider;
alter table categories enable row level security;
alter table providers enable row level security;
alter table coverage enable row level security;
alter table moving_options enable row level security;
alter table reviews enable row level security;
alter table moderation enable row level security;
revoke all on all tables in schema local_services from public,anon,authenticated;
reset search_path;

-- Keep temporary objects after trusted schemas for every public RPC in this application.
do $$declare fn regprocedure;
begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and prosecdef and proname in
 ('cast_signal','resolve_appeal','review_rental','my_reviews','appeal_rental','open_appeals','save_rental','configure_rentals','rental_admin','change_policy','manage_community','member_action','pilot_admin','community_home','find_rentals','rental_map') loop
 execute format('alter function %s set search_path=pg_catalog,community,extensions,pg_temp',fn);
 end loop;
end$$;
notify pgrst,'reload schema';
