begin;
insert into auth.users(id,created_at) select ('20000000-0000-4000-8000-00000000000'||i)::uuid,now()-interval '7 days' from generate_series(1,8)i;
create function pg_temp.member(i int) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','20000000-0000-4000-8000-00000000000'||i,
 'app_metadata',jsonb_build_object('provider','google','role',case when i>=6 then 'admin' else 'user' end))::text,true);
end$$;
set local role authenticated;
do $$
declare a uuid;ticket uuid;replacement uuid;owner_id uuid:='20000000-0000-4000-8000-000000000001';
begin
 perform pg_temp.member(1);
 a:=public.save_rental(19.44,-99.18,8100,'Ficha inicial');
 perform pg_temp.member(2);perform public.cast_signal(a,'confirm');
 perform pg_temp.member(3);perform public.cast_signal(a,'confirm');
 perform pg_temp.member(6);perform public.review_rental(a,'prueba-ficha-01',true);
 perform pg_temp.member(7);perform public.manage_community('revoke',a,'prueba-retiro-01');
 perform pg_temp.member(1);
 if exists(select from public.my_reviews()) then raise exception 'Mezcla de trámites';end if;
 if (public.review_inbox()->'credits'->0->>'id')::uuid is distinct from a then raise exception 'Falta recurso';end if;
 ticket:=public.request_review('credit',a,'Solicito revisar mi reconocimiento');
 perform pg_temp.member(7);
 begin
 perform public.decide_review(ticket,true,'autorizacion propia');
 raise exception 'Decisión propia';
 exception when raise_exception then if sqlerrm not like 'Se requiere otra%' then raise;end if;end;
 perform pg_temp.member(8);
 perform public.decide_review(ticket,true,'testigos revisados');
 if (public.pilot_admin()->'stats'->>'revoked')::int<>0 then raise exception 'Retiro duplicado';end if;
 begin
 perform public.decide_review(ticket,true,'repetir decision');
 raise exception 'Doble decisión';
 exception when raise_exception then if sqlerrm<>'Revisión denegada' then raise;end if;end;
 perform pg_temp.member(1);
 if (public.community_home()->'member'->>'score')::int is distinct from 1 then raise exception 'Saldo incorrecto';end if;
 ticket:=public.request_review('correction',a,'Cambió el precio del letrero',8200,'Ficha corregida');
 perform pg_temp.member(6);
 perform public.decide_review(ticket,true,'imagen revisada');
 perform pg_temp.member(1);
 select (q->>'replacement')::uuid into strict replacement from jsonb_array_elements(public.review_inbox()->'mine') q where q->>'category'='correction';
 if not exists(select from public.rental_map(-100,18,-98,21) where id=replacement and price=8200 and state='black') then raise exception 'No se aisló la ficha';end if;
 if exists(select from public.rental_map(-100,18,-98,21) where id=a) then raise exception 'Versión vieja publicada';end if;
 perform pg_temp.member(4);perform public.cast_signal(replacement,'confirm');
 perform pg_temp.member(5);perform public.cast_signal(replacement,'confirm');
 perform pg_temp.member(6);
 begin
 perform public.review_rental(replacement,'nueva referencia de la ficha',true);
 raise exception 'Doble reconocimiento';
 exception when raise_exception then if sqlerrm not like 'La aportación original%' then raise;end if;end;
 perform public.manage_community('suspend',owner_id,'verificación pendiente');
 perform pg_temp.member(1);
 if (public.review_inbox()->>'can_appeal')::boolean is not true then raise exception 'Suspensión sin recurso';end if;
 ticket:=public.request_review('account',null,'Solicito revisión de suspensión');
 begin
 perform public.request_review('credit',a,'No se permite durante suspensión');
 raise exception 'Acceso indebido';
 exception when raise_exception then if sqlerrm<>'Cuenta suspendida' then raise;end if;end;
 perform pg_temp.member(6);
 begin
 perform public.decide_review(ticket,true,'autorizacion propia');
 raise exception 'Sin recusación';
 exception when raise_exception then if sqlerrm not like 'Se requiere otra%' then raise;end if;end;
 perform pg_temp.member(7);perform public.decide_review(ticket,true,'Medida incorrecta');
 perform pg_temp.member(1);
 if (public.community_home()->'member'->>'score')::int is distinct from 0 then raise exception 'Restitución indebida';end if;
end$$;
reset role;
select 1/(count(*)=3)::int from community.credit_history h join community.reputation_events e using(report)
 where e.beneficiary='20000000-0000-4000-8000-000000000001';
select 1/(count(*)=1)::int from community.requests q join community.rental_reports r on q.report=r.id
 join community.rental_reports newer on newer.id=q.replacement and newer.expires_at=r.expires_at and newer.property=r.property
 where requester='20000000-0000-4000-8000-000000000001';
rollback;
