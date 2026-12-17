-- Versioned policy. Only mutable fields listed here can be patched.
create function public.change_policy(patch jsonb, reason text, expected bigint, restore bigint default null)
returns bigint language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=lock_actor(true); cfg app_settings; v bigint;
begin
 select * into cfg from app_settings order by version desc limit 1;
 if expected is distinct from cfg.version then raise exception 'Versión desactualizada';end if;
 if length(trim(coalesce(reason,''))) not between 5 and 250 then raise exception 'Motivo requerido'; end if;
 if restore is not null then
 select * into strict cfg from app_settings where version=restore;
 else
 if jsonb_typeof(patch) is distinct from 'object' or exists(
 select from jsonb_each(patch) as kv where key in ('services','calculator','version') or
 jsonb_typeof(value) is distinct from jsonb_typeof(to_jsonb(cfg)->key)
 or (jsonb_typeof(value)='number' and value::text !~ '^[0-9]+$'))
 then raise exception 'Configuración no permitida';end if;
 cfg:=jsonb_populate_record(cfg,patch);
 end if;
 insert into app_settings(days,extended,fraud,inactive,trusted,daily,hourly,witnesses,minimum_hours,points,bronze,silver,gold,alerts,honors,publishing,confirmations,inactivity)
 values(cfg.days,cfg.extended,cfg.fraud,cfg.inactive,cfg.trusted,cfg.daily,cfg.hourly,cfg.witnesses,cfg.minimum_hours,cfg.points,cfg.bronze,cfg.silver,cfg.gold,cfg.alerts,cfg.honors,cfg.publishing,cfg.confirmations,cfg.inactivity)
 returning version into v;
 insert into audit_logs(actor,action,reason) values(u,'config '||v||coalesce(' restore '||restore,''),trim(reason));
 return v;
end$$;
create or replace function public.configure_rentals(d int,x int,f int,i int,t int,reason text,restore bigint default null)
returns bigint language plpgsql security definer set search_path=pg_catalog,community as $$
begin
 return public.change_policy(jsonb_build_object('days',d,'extended',x,'fraud',f,'inactive',i,'trusted',t),reason,(select max(version) from app_settings),restore);
end$$;

create function public.manage_community(operation text,target uuid,reason text)
returns void language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=lock_actor(true); recipient_id uuid;
begin
 if length(trim(coalesce(reason,''))) not between 5 and 250 or target is null then raise exception 'Motivo requerido';end if;
 if operation in ('restrict','suspend','restore') then
 if target=u or exists(select from auth.users where id=target and raw_app_meta_data->>'role'='admin') then raise exception 'Identidad protegida'; end if;
 update profiles set restricted=operation='restrict',suspended=operation='suspend' where id=target;
 if not found then raise exception 'Cuenta inexistente';end if;
 perform reassess(target);
 perform notice(target,case operation when 'restore' then 'Cuenta activa' when 'restrict' then 'Contribuciones restringidas' else 'Cuenta suspendida' end);
 elsif operation in ('close','reopen') then
 update feedback set handled_at=case when operation='close' then now() end where id=target returning sender into recipient_id;
 if not found then raise exception 'Mensaje inexistente';end if;
 perform notice(recipient_id,case when operation='close' then 'Comentario atendido' else 'Comentario en revisión' end);
 elsif operation='revoke' then
 if not exists(select from reputation_events where report=target and beneficiary<>u)
 or exists(select from rental_votes where voter=u and report=target) then raise exception 'Revocación denegada';end if;
 perform invalidate(target,u,reason);
 return;
 else raise exception 'Operación no permitida';end if;
 insert into audit_logs(actor,action,reason) values(u,operation||' '||target,reason);
end$$;

create function public.member_action(operation text,content text default null)
returns void language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=actor();
begin
 if operation='feedback' then
 if length(trim(coalesce(content,''))) not between 5 and 500 or (select count(*) from feedback where sender=u and created_at>now()-interval '1 day')>=5 then raise exception 'Revisa tu mensaje o el límite diario';end if;
 insert into feedback(sender,message) values(u,trim(content));
 elsif operation='seen' then update notifications set seen=true where recipient=u;
 elsif operation='alias' then update profiles set honor_alias=nullif(trim(content),'') where id=u;
 else raise exception 'Operación desconocida';end if;
end$$;

create function public.community_home() returns jsonb language sql stable security definer set search_path=pg_catalog,community as $$
 select jsonb_build_object(
 'publishing',cfg.publishing,'confirmations',cfg.confirmations,'inactivity',cfg.inactivity,'honors',cfg.honors,
 'thresholds',array[cfg.bronze,cfg.silver,cfg.gold],
 'member',(select to_jsonb(m)-'id' from recognition m where m.id=auth.uid()),
 'restricted',coalesce((select suspended or restricted from profiles where id=auth.uid()),false),
 'board',case when cfg.honors then (select jsonb_agg(b) from
 (select honor_alias,awards from recognition where honor_alias is not null and cardinality(awards)>0 order by score desc,honor_alias limit 20) b) end,
 'inbox',(select jsonb_agg(n) from (select message,seen,created_at from notifications where recipient=auth.uid() order by created_at desc limit 20)n))
 from app_settings cfg order by version desc limit 1
$$;

create function public.pilot_admin(page_index int default 0,search_term text default '') returns jsonb
language plpgsql security definer set search_path=pg_catalog,community as $$
declare skip_rows int; term text:=left(trim(coalesce(search_term,'')),80);
begin
 perform actor(true);
 skip_rows:=least(100000,greatest(0,page_index))*25;
 return jsonb_build_object(
 'versions',(select jsonb_agg(a order by version desc) from app_settings a),
 'stats',jsonb_build_object('members',(select count(*) from profiles),'active',(select count(*) from states where active and expires_at>now() and state<>'red'),
 'pending',(select count(*) from feedback where handled_at is null),'awards',(select count(*) from earned),'revoked',(select count(*) from revocations)),
 'members',(select jsonb_agg(m) from (select p.id,p.honor_alias,p.restricted,p.suspended,h.score,h.awards
 from profiles p left join recognition h on h.id=p.id where strpos(lower(concat(p.id,' ',p.honor_alias)),lower(term))>0
 order by p.id limit 25 offset skip_rows)m),
 'feedback',(select jsonb_agg(f) from (select * from feedback where strpos(lower(concat(sender,' ',message)),lower(term))>0
 order by handled_at nulls first,created_at desc,id limit 25 offset skip_rows)f),
 'reports',(select jsonb_agg(q) from (select r.id,r.author,r.description,r.state,r.price,r.active,r.expires_at,r.yes,r.bad,r.risk,r.gone,
 cardinality(independent(r.id)) as eligible,s.witnesses,m.decision,e.report is not null as earned,x.report is not null as revoked
 from states r join app_settings s using(version) left join moderation_cases m on m.report=r.id
 left join earned e on e.report=r.id left join revocations x on x.report=r.id
 where strpos(lower(concat(r.id,' ',r.author,' ',r.description)),lower(term))>0
 order by (r.state='red') desc,r.created_at desc,r.id limit 25 offset skip_rows)q),
 'history',(select jsonb_agg(q) from (select * from audit_logs where strpos(lower(concat(actor,' ',action,' ',reason)),lower(term))>0 order by id desc limit 25 offset skip_rows)q));
end$$;
revoke all on function public.change_policy(jsonb,text,bigint,bigint),public.manage_community(text,uuid,text),public.member_action(text,text),public.pilot_admin(int,text),public.community_home() from public,anon,authenticated;
grant execute on function public.change_policy(jsonb,text,bigint,bigint),public.manage_community(text,uuid,text),public.member_action(text,text),public.pilot_admin(int,text),public.community_home() to authenticated;
grant execute on function public.community_home() to anon;

-- Filter before the page boundary. Bounding boxes are search areas, not municipal boundaries.
create function public.find_rentals(w float8,s float8,e float8,n float8,low_price int,high_price int,signal_filter text,keywords text,page_index int)
returns table(id uuid,lat float8,lng float8,price int,description text,created_at timestamptz,expires_at timestamptz,state text,mine text,owned boolean)
language sql stable security definer set search_path=pg_catalog,community,extensions as $$
 select r.id,round(st_y(p.point)::numeric,3)::float8,round(st_x(p.point)::numeric,3)::float8,r.price,r.description,r.created_at,r.expires_at,r.state,v.kind::text,r.author=auth.uid()
 from states r join properties p on p.id=r.property left join rental_votes v on v.report=r.id and v.voter=auth.uid()
 where r.active and r.expires_at>now() and r.state<>'red'
 and p.point && st_makeenvelope(w,s,e,n,4326)
 and (low_price is null or r.price>=low_price) and (high_price is null or r.price<=high_price)
 and (signal_filter is null or r.state=signal_filter)
 and strpos(lower(coalesce(r.description,'')),lower(left(trim(coalesce(keywords,'')),80)))>0
 order by r.created_at desc,r.id limit 51 offset least(10000,greatest(0,page_index))*50
$$;
revoke all on function public.find_rentals from public,anon,authenticated;
grant execute on function public.find_rentals to anon,authenticated;
