-- Separate appeals for points and account restrictions. Neither action republishes a rental.
set search_path=community,pg_catalog,extensions,pg_temp;
create table credit_history(
 id bigint generated always as identity primary key,
 report uuid not null references reputation_events,actor uuid not null references profiles,
 restored boolean not null,reason text not null,decided_at timestamptz not null default now());
create index latest_credit on credit_history(report,id desc);
insert into credit_history(report,actor,restored,reason,decided_at)
 select report,reviewer,false,reason,recorded_at from revocations;

create table requests(
 id uuid primary key default gen_random_uuid(),
 requester uuid not null references profiles,category text not null check(category in ('credit','account','correction')),
 report uuid references rental_reports,credit_id bigint unique references credit_history,
 sanction_id bigint unique references audit_logs,description text,price int check(price between 1 and 10000000),
 explanation text not null check(length(trim(explanation)) between 10 and 500),
 opened_at timestamptz not null default now(),reviewer uuid references profiles,
 accepted boolean,reason text,resolved_at timestamptz,replacement uuid unique references rental_reports,
 check(reviewer<>requester),
 check((category='account' and report is null and sanction_id is not null)
 or (category='credit' and report is not null and credit_id is not null)
 or (category='correction' and report is not null and (price is not null or length(trim(coalesce(description,'')))>0))));
create unique index one_open_edit on requests(report) where category='correction' and resolved_at is null;
create index personal_requests on requests(requester,opened_at desc);
create index request_queue on requests(opened_at) where resolved_at is null;
alter table credit_history enable row level security;
alter table requests enable row level security;
revoke all on requests,credit_history from public,anon,authenticated;

create or replace view earned as
 select e.* from reputation_events e where cardinality(e.supporters)>0
 and coalesce((select restored from credit_history h where h.report=e.report order by h.id desc limit 1),true);

create or replace function community.invalidate(target uuid,u uuid,why text) returns void language plpgsql as $$
declare beneficiary_id uuid;
begin
 select beneficiary into beneficiary_id from earned where report=target;
 if not found then return;end if;
 insert into revocations values(target,u,why,now()) on conflict do nothing;
 insert into credit_history(report,actor,restored,reason) values(target,u,false,why);
 insert into audit_logs(actor,action,reason) values(u,'revoke '||target,why);
 perform notice(beneficiary_id,'Se retiró un reconocimiento. Puedes pedir una revisión de puntos sin cambiar la visibilidad del anuncio.');
end$$;

-- An earlier version attached an award dispute to moderation. Do not mix these queues.
create or replace function public.my_reviews() returns table(id uuid,description text,decision text,pending boolean)
language sql stable security definer set search_path=pg_catalog,community,pg_temp as $$
 select r.id,r.description,coalesce(m.decision,'pending'),m.appealed_at is not null and m.resolved_at is null
 from rental_reports r join moderation_cases m on r.id=m.report
 where r.author=auth.uid() and not exists(select from requests q where q.report=r.id and q.replacement is not null) and m.resolved_at is null and (not r.active or coalesce(m.decision,'pending')='pending')
$$;
create or replace function public.appeal_rental(target uuid, explanation text) returns void
language plpgsql security definer set search_path=pg_catalog,community,pg_temp as $$
declare u uuid;
begin
 perform pg_advisory_xact_lock(76220191);
 u:=actor();
 if length(trim(coalesce(explanation,''))) not between 10 and 500 then raise exception 'Falta contexto'; end if;
 update moderation_cases m set appeal=explanation,appealed_at=now()
 from rental_reports r where r.id=target and r.author=u and m.report=r.id and m.appealed_at is null
 and m.resolved_at is null and (not r.active or coalesce(m.decision,'pending')='pending')
 and not exists(select from requests q where q.report=target and q.replacement is not null);
 if not found then raise exception 'Apelación denegada'; end if;
 insert into audit_logs(actor,action,reason) values(u,'appeal '||target,'Revisión solicitada');
end$$;

-- A suspended member may only read their own cases and contest a sanction.
create function community.requester() returns uuid language plpgsql as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'provider','')<>'google'
 then raise exception 'Acceso denegado';end if;
 return auth.uid();
end$$;
create function community.latest_sanction(member_id uuid) returns bigint language sql stable as $$
 select id from audit_logs where action in ('suspend '||member_id,'restrict '||member_id,'restore '||member_id)
 order by id desc limit 1
$$;
-- A later staff decision closes any stale account request without reapplying the prior measure.
create function community.close_stale_request() returns trigger language plpgsql set search_path=pg_catalog,community,pg_temp as $$
begin
 if new.action ~ '^(suspend|restore|restrict) [a-f0-9-]{36}$' then
 update requests set reviewer=new.actor,resolved_at=now(),accepted=new.action like 'restore %',reason='Medida actualizada por moderación'
 where category='account' and requester=split_part(new.action,' ',2)::uuid and resolved_at is null;
 end if;
 return new;
end$$;
create trigger changed_measure after insert on audit_logs for each row execute function community.close_stale_request();

create function public.request_review(kind text,target uuid,context_text text,amount int default null,details text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,community,pg_temp as $$
declare u uuid:=requester(); ticket uuid; original rental_reports; credit bigint; sanction bigint;
begin
 perform pg_advisory_xact_lock(76220191);
 if kind='account' then
 if not exists(select from profiles where id=u and (restricted or suspended)) or target is not null then raise exception 'Solicitud denegada';end if;
 sanction:=latest_sanction(u);
 if sanction is null then raise exception 'Sanción sin registro';end if;
 else
 perform lock_actor();
 select * into original from rental_reports where id=target and author=u for update;
 if not found then raise exception 'Solicitud denegada';end if;
 if kind='credit' then
 select id into credit from credit_history where report=target order by id desc limit 1;
 if credit is null or exists(select from earned where report=target) then raise exception 'No hay retiro vigente';end if;
 elsif kind='correction' then
 if not exists(select from moderation_cases where report=target)
 and not exists(select from rental_votes v where v.report=target and v.kind is not null)
 then raise exception 'Usa la edición directa';end if;
 if not original.active or original.expires_at<=now() or length(details)>500 or details ~* '[0-9][ .()+0-9-]{8,}[0-9]|@|https?://'
 or (amount is not distinct from original.price and details is not distinct from original.description)
 or (select count(*) from requests where requester=u and category='correction' and opened_at>now()-interval '1 day')>=5
 or not (select publishing from app_settings order by version desc limit 1)
 then raise exception 'Corrección inválida';end if;
 else raise exception 'Tipo desconocido'; end if;
 end if;
 insert into requests(requester,category,report,credit_id,sanction_id,explanation,price,description)
 values(u,kind,target,credit,sanction,context_text,case when kind='correction' then amount end,case when kind='correction' then details end)
 returning id into ticket;
 insert into audit_logs(actor,action,reason) values(u,'request '||ticket,kind);
 return ticket;
end$$;

create function public.review_inbox() returns jsonb language plpgsql security definer set search_path=pg_catalog,community,pg_temp as $$
declare u uuid:=requester();
begin
 return jsonb_build_object(
 'protected_reports',(select jsonb_agg(r.id) from rental_reports r
 where r.author=u and r.active and r.expires_at>now() and (exists(select from moderation_cases where report=r.id) or exists(select from rental_votes where report=r.id and kind is not null))),
 'can_appeal',exists(select from profiles p where p.id=u and (p.suspended or p.restricted) and latest_sanction(u) is not null
 and not exists(select from requests where sanction_id=latest_sanction(u))),
 'credits',(select jsonb_agg(x) from (
 select r.id,r.description,r.created_at from rental_reports r
 join lateral(select * from credit_history h where h.report=r.id order by h.id desc limit 1) last_change on true
 where r.author=u and not last_change.restored and not exists(select from profiles where id=u and (suspended or restricted)) and not exists(select from requests where credit_id=last_change.id)
 order by last_change.id desc) x),
 'mine',(select jsonb_agg(x) from (select id,category,report,opened_at,accepted,resolved_at,replacement from requests where requester=u order by opened_at desc limit 50)x),
 'queue',case when auth.jwt()->'app_metadata'->>'role'='admin' and not exists(select from profiles where id=u and (restricted or suspended))
 then (select jsonb_agg(x) from (select q.id,q.category,q.requester,q.report,q.explanation,q.price,q.description,
 r.price as previous_price,r.description as previous_description,coalesce(h.reason,l.reason) as prior_reason
 from requests q left join rental_reports r on r.id=q.report left join credit_history h on h.id=q.credit_id left join audit_logs l on l.id=q.sanction_id
 where q.resolved_at is null order by q.opened_at limit 100)x) end);
end$$;

create function public.decide_review(ticket uuid,approve boolean,reference_text text)
returns void language plpgsql security definer set search_path=pg_catalog,community,extensions,pg_temp as $$
declare u uuid:=lock_actor(true); q requests; r states; new_report uuid; original reputation_events;
begin
 select * into q from requests where id=ticket and resolved_at is null and requester<>u for update;
 if not found or approve is null or length(trim(coalesce(reference_text,''))) not between 8 and 250 then raise exception 'Revisión denegada';end if;
 if q.category='account' then
 if exists(select from audit_logs where id=q.sanction_id and actor=u) then raise exception 'Se requiere otra persona revisora';end if;
 if approve then
 if latest_sanction(q.requester) is distinct from q.sanction_id then raise exception 'Medida desactualizada';end if;
 perform public.manage_community('restore',q.requester,reference_text);
 end if;
 else
 perform 1 from rental_reports where id=q.report for update;
 select * into strict r from states where id=q.report;
 if exists(select from rental_votes where report=q.report and voter=u) then raise exception 'Conflicto de interés'; end if;
 if q.category='credit' then
 select * into strict original from reputation_events where report=q.report;
 if original.reviewer=u or exists(select from credit_history where id=q.credit_id and actor=u) then raise exception 'Se requiere otra persona revisora';end if;
 if approve then
 if (select max(id) from credit_history where report=q.report)<>q.credit_id
 or exists(select from earned where report=q.report) or not r.active or r.state<>'green' or r.bad+r.risk+r.gone>0
 or exists(select from profiles where id in (q.requester,original.reviewer) and (suspended or restricted))
 or (select count(*) from unnest(independent(q.report)) witness where witness=any(original.supporters))
   <(select witnesses from app_settings where version=r.version)
 then raise exception 'Corroboración insuficiente';end if;
 insert into credit_history(report,actor,restored,reason) values(q.report,u,true,reference_text);
 end if;
 elsif approve then
 if not r.active or r.expires_at<=now() or r.state='red' or r.bad+r.risk+r.gone>0
 or exists(select from profiles where id=q.requester and (suspended or restricted))
 or exists(select from moderation_cases where report=q.report and appealed_at is not null and resolved_at is null)
 or not (select publishing from app_settings order by version desc limit 1)
 then raise exception 'La ficha necesita moderación';end if;
 update rental_reports set active=false where id=q.report;
 insert into rental_reports(property,author,price,description,created_at,expires_at,version)
 values(r.property,r.author,q.price,q.description,r.created_at,r.expires_at,r.version) returning id into new_report;
 insert into price_history values(new_report,clock_timestamp(),q.price);
 end if;
 end if;
 update requests set reviewer=u,reason=reference_text,resolved_at=now(),accepted=approve,replacement=new_report where id=ticket;
 insert into audit_logs(actor,action,reason) values(u,'decide '||ticket||' '||approve,reference_text);
 perform notice(q.requester,case when approve then 'Solicitud aceptada.' else 'Solicitud rechazada tras revisión.' end);
end$$;

-- Corrections preserve the original property and expiry, never create a second reward.
create function community.one_property_credit() returns trigger language plpgsql set search_path=pg_catalog,community,pg_temp as $$
begin
 if exists(select from rental_reports r join rental_reports other using(property)
 join reputation_events e on e.report=other.id where r.id=new.report and other.id<>new.report)
 then raise exception 'La aportación original ya recibió reconocimiento';end if;
 return new;
end$$;
create trigger property_credit before insert on reputation_events for each row execute function community.one_property_credit();
revoke all on function public.request_review(text,uuid,text,int,text),public.review_inbox(),public.decide_review(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.request_review(text,uuid,text,int,text),public.review_inbox(),public.decide_review(uuid,boolean,text) to authenticated;
create or replace function public.pilot_admin(page_index int default 0,search_term text default '') returns jsonb
language plpgsql security definer set search_path=pg_catalog,community,pg_temp as $$
declare skip_rows int; term text:=left(trim(coalesce(search_term,'')),80);
begin
 perform actor(true);
 skip_rows:=least(100000,greatest(0,page_index))*25;
 return jsonb_build_object(
 'versions',(select jsonb_agg(a order by version desc) from app_settings a),
 'stats',jsonb_build_object('members',(select count(*) from profiles),'active',(select count(*) from states where active and expires_at>now() and state<>'red'),
 'pending',(select count(*) from feedback where handled_at is null),'awards',(select count(*) from earned),'revoked',(select count(*) from revocations x where not exists(select from earned e where e.report=x.report))),
 'members',(select jsonb_agg(m) from (select p.id,p.honor_alias,p.restricted,p.suspended,h.score,h.awards
 from profiles p left join recognition h on h.id=p.id where strpos(lower(concat(p.id,' ',p.honor_alias)),lower(term))>0
 order by p.id limit 25 offset skip_rows)m),
 'feedback',(select jsonb_agg(f) from (select * from feedback where strpos(lower(concat(sender,' ',message)),lower(term))>0
 order by handled_at nulls first,created_at desc,id limit 25 offset skip_rows)f),
 'reports',(select jsonb_agg(q) from (select r.id,r.author,r.description,r.state,r.price,r.active,r.expires_at,r.yes,r.bad,r.risk,r.gone,
 cardinality(independent(r.id)) as eligible,s.witnesses,m.decision,e.report is not null as earned,x.report is not null and e.report is null as revoked
 from states r join app_settings s using(version) left join moderation_cases m on m.report=r.id
 left join earned e on e.report=r.id left join revocations x on x.report=r.id
 where strpos(lower(concat(r.id,' ',r.author,' ',r.description)),lower(term))>0
 order by (r.state='red') desc,r.created_at desc,r.id limit 25 offset skip_rows)q),
 'history',(select jsonb_agg(q) from (select * from audit_logs where strpos(lower(concat(actor,' ',action,' ',reason)),lower(term))>0 order by id desc limit 25 offset skip_rows)q));
end$$;
reset search_path;
notify pgrst,'reload schema';
