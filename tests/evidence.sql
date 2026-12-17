-- Auth fixtures with verified provider claims, isolated by transaction.
begin;
insert into auth.users(id,created_at) select ('10000000-0000-4000-8000-00000000000'||i)::uuid,
 case when i=5 then now() else now()-interval '30 days' end from generate_series(1,8)i;
create function pg_temp.as_member(i int) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub','10000000-0000-4000-8000-00000000000'||i,
 'app_metadata',jsonb_build_object('provider','google','role',case when i=6 then 'admin' else 'user' end))::text,true);
end$$;
set local role authenticated;
do $$
declare a uuid;b uuid;c uuid;d uuid;
begin
 perform pg_temp.as_member(1);
 a:=public.save_rental(19.45,-99.13,7900,'Muestra 1');
 perform pg_temp.as_member(2);
 b:=public.save_rental(19.45,-99.14,8000,'Muestra 2');
 perform public.cast_signal(a,'confirm');
 perform pg_temp.as_member(5);
 perform public.cast_signal(a,'confirm');
 perform pg_temp.as_member(6);
 begin
 perform public.review_rental(a,'evidencia-edad-01',true);
 raise exception 'Una cuenta nueva generó puntos';
 exception when raise_exception then if sqlerrm not like 'Sin corroboración%' then raise;end if;end;
 perform pg_temp.as_member(5);perform public.cast_signal(a,null);
 perform pg_temp.as_member(4);perform public.cast_signal(a,'confirm');
 perform pg_temp.as_member(6);perform public.review_rental(a,'evidencia-original',true);
 perform pg_temp.as_member(1);
 if (public.community_home()->'member'->>'score')::int is distinct from 1 then raise exception 'Falta crédito';end if;
 perform pg_temp.as_member(3);
 c:=public.save_rental(19.45,-99.15,8100,'Muestra 3');
 perform public.cast_signal(b,'confirm');
 perform pg_temp.as_member(1);perform public.cast_signal(c,'confirm');
 -- 2 -> 1, 3 -> 2, 1 -> 3. The last signal closes the cycle.
 if (public.community_home()->'member'->>'score')::int is distinct from 0 then raise exception 'Ciclo sin revocación';end if;
 perform pg_temp.as_member(4);
 d:=public.save_rental(19.46,-99.14,8200,'Muestra 4');
 perform pg_temp.as_member(7);perform public.cast_signal(d,'confirm');
 perform pg_temp.as_member(8);perform public.cast_signal(d,'confirm');
 perform pg_temp.as_member(6);
 begin
 perform public.review_rental(d,'evidencia-original',true);
 raise exception 'Se reutilizó evidencia';
 exception when raise_exception then if sqlerrm not like 'Sin corroboración%' then raise;end if;end;
 perform public.review_rental(d,'evidencia-distinta-4',true);
 begin
 perform public.change_policy('{"services":true}','Prueba de bloqueo',1);
 raise exception 'Servicios expuestos';
 exception when raise_exception then if sqlerrm not in ('Configuración no permitida','Versión desactualizada') then raise;end if;end;
end$$;
reset role;
select 1/(count(*)=1)::int from community.revocations where reviewer='10000000-0000-4000-8000-000000000001';
select 1/(not has_schema_privilege('authenticated','local_services','usage'))::int;
rollback;
