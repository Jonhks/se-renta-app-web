-- Phase 2. The pilot serializes trust mutations before taking any row locks.
-- Public map reads and administrative queries do not acquire this lock.
set search_path=community,pg_catalog;
alter table app_settings
 add column daily int not null default 10 check(daily between 1 and 50),
 add column hourly int not null default 30 check(hourly between 1 and 120),
 add column witnesses int not null default 2 check(witnesses between 2 and 10),
 add column minimum_hours int not null default 24 check(minimum_hours between 1 and 720),
 add column points int not null default 1 check(points between 1 and 5),
 add column bronze int not null default 1 check(bronze between 1 and 100),
 add column silver int not null default 5 check(silver between bronze+1 and 500),
 add column gold int not null default 20 check(gold between silver+1 and 1000),
 add column alerts boolean not null default true,
 add column honors boolean not null default true,
 add column publishing boolean not null default true,
 add column confirmations boolean not null default true,
 add column inactivity boolean not null default true;
alter table profiles add column restricted boolean not null default false,
 add column honor_alias text check(honor_alias ~ '^[A-Za-z0-9_]{3,24}$');
create unique index unique_honor_alias on profiles(lower(honor_alias));
alter table feedback add column created_at timestamptz default now(), add column handled_at timestamptz;
alter table notifications add column created_at timestamptz default now(), add column seen boolean not null default false;
alter table reputation_events add column points integer not null default 1,
 add column supporters uuid[] not null default '{}';
create table revocations(report uuid primary key references reputation_events, reviewer uuid not null references profiles,
 reason text not null, recorded_at timestamptz not null default now());
create table endorsements(voter uuid references profiles, author uuid references profiles, report uuid references rental_reports,
 recorded_at timestamptz not null default now(), primary key(voter,report),check(voter<>author));
insert into endorsements select v.voter,r.author,r.id,v.updated_at from rental_votes v join rental_reports r on r.id=v.report where v.kind='confirm' and v.voter<>r.author;
create index endorsement_graph on endorsements(voter,author,recorded_at);
create index endorsement_target on endorsements(author,recorded_at);
create index vote_history on rental_votes(voter,updated_at);
create index report_history on rental_reports(author,created_at);
create index event_history on reputation_events(beneficiary,awarded_at);
create index inbox on notifications(recipient,created_at);
create index log_history on audit_logs(actor,recorded_at);
create index live_reports on rental_reports(expires_at) where active;
alter table revocations enable row level security;
alter table endorsements enable row level security;
revoke all on revocations,endorsements from public,anon,authenticated;

create function community.lock_actor(is_admin boolean default false) returns uuid language plpgsql as $$
declare u uuid;
begin
 perform pg_advisory_xact_lock(76220191);
 u:=actor(is_admin);
 if (select restricted from profiles where id=u) then raise exception 'Cuenta restringida'; end if;
 return u;
end$$;

create function community.notice(recipient_id uuid,body text) returns void language sql as $$
 insert into notifications(recipient,message) select recipient_id,body
 where (select alerts from app_settings order by version desc limit 1)
$$;
-- Prior awards without a witness snapshot need human reconciliation before this release.
do $$begin
 if exists(select from reputation_events where cardinality(supporters)=0) then
 raise exception 'Hay reconocimientos previos sin testigos. Conciliar antes de continuar.';
 end if;
end$$;
create view earned as
 select e.* from reputation_events e left join revocations x using(report)
 where x.report is null and cardinality(e.supporters)>0;
create view standing as
 select p.id,p.honor_alias,coalesce(sum(e.points),0)::int score,count(e.report)::int contributions
 from profiles p left join earned e on e.beneficiary=p.id
 where not p.suspended and not p.restricted group by p.id;
create view recognition as
 select h.*,array_remove(array[
 case when h.score>=s.bronze then 'Primera huella' end,
 case when h.score>=s.silver then 'Guía de barrio' end,
 case when h.score>=s.gold then 'Referente comunitario' end],null) as awards
 from standing h cross join lateral (select * from app_settings order by version desc limit 1) s;

-- A retained graph blocks reciprocal support even after a vote is withdrawn.
-- Ignore direct and two-hop return paths, repeated support for one author,
-- and the same pair of voters moving together between reports.
create function community.independent(target uuid) returns uuid[] language sql stable as $$
 select coalesce(array_agg(v.voter order by v.voter),'{}'::uuid[])
 from rental_reports r join app_settings s using(version)
 join rental_votes v on v.report=r.id join profiles p on p.id=v.voter
 join auth.users a on a.id=v.voter
 where r.id=target and v.kind='confirm' and not p.suspended and not p.restricted
 and v.voter<>r.author and a.created_at <= v.updated_at-make_interval(hours=>s.minimum_hours)
 and not exists(select from endorsements x where x.voter=r.author and x.recorded_at>=now()-interval '90 days'
   and (x.author=v.voter or exists(select from endorsements y where y.voter=x.author and y.author=v.voter and y.recorded_at>=now()-interval '90 days')))
 and not exists(select from endorsements x where x.voter=v.voter and x.author=r.author and x.report<>target and x.recorded_at>=now()-interval '30 days')
 and not exists(select from endorsements x join endorsements y on x.report=y.report and y.voter<>x.voter
   join rental_votes other on other.report=target and other.voter=y.voter and other.kind='confirm'
   where x.voter=v.voter and x.report<>target and x.recorded_at>=now()-interval '30 days')
$$;
create function community.invalidate(target uuid,u uuid,why text) returns void language plpgsql as $$
declare beneficiary_id uuid;
begin
 select beneficiary into beneficiary_id from reputation_events where report=target;
 if not found then return; end if;
 insert into revocations values(target,u,why,now()) on conflict do nothing;
 if found then
 insert into audit_logs(actor,action,reason) values(u,'revoke '||target,why);
 perform notice(beneficiary_id,'Se retiró un reconocimiento tras revisar la evidencia. Puedes solicitar revisión.');
 insert into moderation_cases(report,decision) values(target,'revoked')
 on conflict(report) do update set decision='revoked' where moderation_cases.decision='verified';
 end if;
end$$;
create function community.reassess(u uuid) returns void language plpgsql as $$
declare item record;
begin
 for item in select e.report from earned e join rental_reports r on r.id=e.report join app_settings s using(version)
 where u=any(e.supporters) or e.beneficiary=u or e.reviewer=u
 or exists(select from endorsements x where x.author=u and x.voter=e.beneficiary and x.recorded_at>=now()-interval '90 days') loop
 if exists(select from profiles p join earned e on e.report=item.report
 where p.id=u and (u=e.beneficiary or u=e.reviewer or u=any(e.supporters)) and (p.restricted or p.suspended)) or
 (select count(*) from unnest(independent(item.report)) witness
 where witness=any((select supporters from reputation_events where report=item.report)::uuid[]))
 < (select witnesses from rental_reports join app_settings using(version) where id=item.report) then
 perform invalidate(item.report,auth.uid(),'Corroboración independiente insuficiente');
 end if;
 end loop;
end$$;

create or replace function community.guard_vote() returns trigger language plpgsql set search_path=pg_catalog,community as $$
begin
 if new.voter=(select author from rental_reports where id=new.report) then raise exception 'Autovoto'; end if;
 if tg_op='UPDATE' and old.dismissed_at is not null and new.kind is not null then raise exception 'Evidencia ya revisada'; end if;
 return new;
end$$;

create or replace function public.cast_signal(target uuid,choice text) returns void
language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=lock_actor(); owner_id uuid; cfg app_settings; previous signal;
begin
 select author into owner_id from rental_reports where id=target and active and expires_at>now() and author<>u for update;
 if not found then raise exception 'Voto denegado'; end if;
 select * into cfg from app_settings order by version desc limit 1;
 select kind into previous from rental_votes where report=target and voter=u;
 if choice is not distinct from previous::text then return;end if;
 if choice is not null then
 if (choice='confirm' and not cfg.confirmations) or (choice='inactive' and not cfg.inactivity) then raise exception 'Categoría pausada';end if;
 if (select state from states where id=target)='red' then raise exception 'En revisión';end if;
 if (select count(*) from audit_logs where actor=u and action='vote' and recorded_at>now()-interval '1 hour')>=cfg.hourly then raise exception 'Límite de señales';end if;
 insert into audit_logs(actor,action,reason) values(u,'vote',target::text);
 end if;
 insert into rental_votes(report,voter,kind,updated_at) values(target,u,choice::signal,now())
 on conflict(report,voter) do update set kind=excluded.kind,updated_at=now();
 if choice='confirm' then
 insert into endorsements(voter,author,report) values(u,owner_id,target) on conflict do nothing;
 end if;
 if previous='confirm' or choice='confirm' then perform reassess(u); end if;
 if (select state from states where id=target)='red' then
 insert into moderation_cases(report) values(target)
 on conflict(report) do update set decision='pending',appealed_at=null,resolved_at=null,appeal=null
 where moderation_cases.decision in ('verified','restored');
 perform notice(owner_id,'Un reporte se ocultó de forma preventiva. Solicita revisión desde tu cuenta.');
 end if;
end$$;

create or replace function public.review_rental(target uuid,evidence_ref text,approve boolean) returns void
language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=lock_actor(true); r states; cfg app_settings; voters uuid[];
begin
 perform 1 from rental_reports where id=target for update;
 select * into strict r from states where id=target;
 if u=r.author or length(trim(coalesce(evidence_ref,''))) not between 8 and 200 or approve is null
 or exists(select from rental_votes where report=target and voter=u)
 or exists(select from moderation_cases where report=target and appealed_at is not null and resolved_at is null)
 then raise exception 'Revisión inválida';end if;
 if approve then
 select * into cfg from app_settings where version=r.version;
 voters:=independent(target);
 if r.state<>'green' or cardinality(voters)<cfg.witnesses or r.bad+r.risk+r.gone>0 or not r.active or r.expires_at<=now()
 or exists(select from profiles where id=r.author and (restricted or suspended))
 or exists(select from revocations where report=target)
 or exists(select from reputation_events where report<>target and lower(trim(evidence))=lower(trim(evidence_ref)))
 or exists(select from earned e join rental_reports other on other.id=e.report
   join properties a on a.id=other.property join properties b on b.id=r.property
   where e.report<>target and extensions.st_equals(a.point,b.point) and other.price is not distinct from r.price and other.created_at>now()-interval '30 days')
 then raise exception 'Sin corroboración independiente o evidencia duplicada';end if;
 insert into reputation_events(report,beneficiary,reviewer,evidence,points,supporters) values(target,r.author,u,trim(evidence_ref),cfg.points,voters)
 on conflict do nothing;
 if not found then return; end if;
 perform notice(r.author,'Tu aportación recibió un reconocimiento por evidencia corroborada.');
 else
 update rental_reports set active=false where id=target;
 perform invalidate(target,u,evidence_ref);
 perform notice(r.author,'Se ocultó tu reporte. Puedes solicitar revisión.');
 end if;
 insert into moderation_cases(report,evidence,reviewer,decision) values(target,evidence_ref,u,case when approve then 'verified' else 'hidden' end)
 on conflict(report) do update set evidence=excluded.evidence,reviewer=u,decision=excluded.decision;
 insert into audit_logs(actor,action,reason) values(u,'review '||target||' '||approve,evidence_ref);
end$$;
reset search_path;
create or replace function public.save_rental(lat float8,lng float8,amount int,details text,target uuid default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,community,extensions as $$
declare u uuid:=lock_actor(); cfg app_settings; prop uuid; duration int;
begin
 if details ~* '[0-9][ .()+0-9-]{8,}[0-9]|@|https?://' then raise exception 'Evita datos de contacto'; end if;
 select * into cfg from app_settings order by version desc limit 1;
 if not cfg.publishing then raise exception 'Publicación pausada';end if;
 if target is null then
 if lat is null or lng is null or lat not between 19.04 and 19.61 or lng not between -99.38 and -98.93 then raise exception 'Ubicación inválida'; end if;
 if (select count(*) from rental_reports where author=u and created_at>now()-interval '1 day')>=cfg.daily then raise exception 'Límite diario'; end if;
 duration:=case when (select score from standing where id=u)>=cfg.trusted then cfg.extended else cfg.days end;
 insert into properties(point) values(st_setsrid(st_makepoint(round(lng::numeric,3),round(lat::numeric,3)),4326)) returning id into prop;
 insert into rental_reports(property,author,price,description,expires_at,version)
 values(prop,u,amount,details,now()+make_interval(days=>duration),cfg.version) returning id into target;
 else
 if exists(select from rental_votes where report=target and kind is not null) or exists(select from moderation_cases where report=target) then
 raise exception 'Edición denegada tras recibir evidencia'; end if;
 update rental_reports set price=amount,description=details where id=target and author=u and active and expires_at>now();
 if not found then raise exception 'Edición denegada'; end if;
 insert into audit_logs(actor,action,reason) values(u,'edit',target::text);
 end if;
 insert into price_history values(target,clock_timestamp(),amount);
 return target;
end$$;

create or replace function public.resolve_appeal(target uuid,allow_restore boolean,reference text) returns void language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=lock_actor(true);
begin
 perform 1 from rental_reports where id=target and author<>u for update;
 if not found or allow_restore is null or length(trim(coalesce(reference,''))) not between 8 and 250
 or exists(select from rental_votes where report=target and voter=u) then raise exception 'Revisión denegada';end if;
 update moderation_cases set resolved_at=now(),decision=case when allow_restore then 'restored' else 'upheld' end
 where report=target and reviewer is distinct from u and appealed_at is not null and resolved_at is null;
 if not found then raise exception 'Se requiere otra persona revisora'; end if;
 if allow_restore then
 update rental_votes set dismissed_at=now(),dismissed_kind=kind,kind=null where report=target and kind='fraud';
 end if;
 if not allow_restore then perform invalidate(target,u,reference); end if;
 perform notice((select author from rental_reports where id=target),case when allow_restore then 'Apelación aceptada. El reporte respeta su vigencia original.' else 'Se mantuvo la medida tras la revisión.' end);
 update rental_reports set active=allow_restore where id=target;
 insert into audit_logs(actor,action,reason) values(u,'appeal '||target||' '||allow_restore,reference);
end$$;
