-- Keep original votes for audit. A human ruling only excludes evidence predating that ruling.
alter table community.rental_votes add column dismissed_at timestamptz, add column dismissed_kind community.signal;
alter table community.moderation_cases add column appealed_at timestamptz;
alter table community.moderation_cases add column resolved_at timestamptz;
create function community.guard_vote() returns trigger language plpgsql set search_path=pg_catalog,community as $$
begin
 if new.voter=(select author from rental_reports where id=new.report) then raise exception 'Autovoto'; end if;
 if tg_op='UPDATE' and old.dismissed_at is not null and new.kind is not null then raise exception 'Evidencia ya revisada'; end if;
 if tg_op='INSERT' and not exists(select from rental_votes where report=new.report and voter=new.voter) and (select count(*) from rental_votes where voter=new.voter and updated_at>now()-interval '1 hour')>=30 then raise exception 'Límite de señales'; end if;
 return new;
end$$;
create trigger guard_vote before insert or update of kind on community.rental_votes for each row execute function community.guard_vote();

create function public.my_reviews() returns table(id uuid,description text,decision text,pending boolean) language sql stable security definer set search_path=pg_catalog,community as $$
 select r.id,r.description,coalesce(m.decision,'pending'),m.appealed_at is not null and m.resolved_at is null
 from rental_reports r join moderation_cases m on r.id=m.report
 where r.author=auth.uid() and m.resolved_at is null and (not r.active or m.decision is distinct from 'verified')
$$;
create function public.appeal_rental(target uuid, explanation text) returns void language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=actor();
begin
 if length(trim(coalesce(explanation,''))) not between 10 and 500 then raise exception 'Falta contexto'; end if;
 update moderation_cases m set appeal=explanation,appealed_at=now()
 from rental_reports r where r.id=target and r.author=u and m.report=r.id and m.appealed_at is null and m.decision is distinct from 'verified';
 if not found then raise exception 'Apelación denegada'; end if;
 insert into audit_logs(actor,action,reason) values(u,'appeal '||target,'Revisión solicitada');
end$$;
create function public.open_appeals() returns table(id uuid,description text,explanation text) language plpgsql security definer set search_path=pg_catalog,community as $$
begin
 perform actor(true);
 return query select r.id,r.description,m.appeal from moderation_cases m join rental_reports r on r.id=m.report
 where m.appealed_at is not null and m.resolved_at is null order by m.appealed_at;
end$$;
create function public.resolve_appeal(target uuid,allow_restore boolean,reference text) returns void language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=actor(true);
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
 update rental_reports set active=allow_restore where id=target;
 insert into audit_logs(actor,action,reason) values(u,'appeal '||target||' '||allow_restore,reference);
end$$;
revoke all on function public.my_reviews(), public.appeal_rental(uuid,text), public.open_appeals(), public.resolve_appeal(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.my_reviews(), public.appeal_rental(uuid,text), public.open_appeals(), public.resolve_appeal(uuid,boolean,text) to authenticated;
