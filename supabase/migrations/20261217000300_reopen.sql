-- A previous verification must not block a new fraud review. Keep prior reviewer for recusal.
create or replace function public.cast_signal(target uuid, choice text) returns void
language plpgsql security definer set search_path=pg_catalog,community as $$
declare u uuid:=actor();
begin
 perform 1 from rental_reports where id=target and active and expires_at>now() and author<>u for update;
 if not found then raise exception 'Voto denegado'; end if;
 if choice is not null and (select state from states where id=target)='red' then raise exception 'En revisión'; end if;
 insert into rental_votes values(target,u,choice::signal,now())
 on conflict(report,voter) do update set kind=excluded.kind,updated_at=now();
 if (select state from states where id=target)='red' then
 insert into moderation_cases(report) values(target)
 on conflict(report) do update set decision='pending', appealed_at=null, resolved_at=null, appeal=null
 where moderation_cases.decision in ('verified','restored');
 end if;
end$$;
