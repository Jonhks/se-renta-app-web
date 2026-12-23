-- Run after cloud/private.sql, inside a local rollback-only transaction.
insert into auth.users(id,email_confirmed_at,raw_app_meta_data,created_at)
select ('30000000-0000-4000-8000-00000000000'||i)::uuid,now(),
 jsonb_build_object('provider','google','pilot',i<>2,'role',case when i=4 then 'admin' else 'user' end),now()-interval '10 days'
from generate_series(1,4)i;
set local role anon;
do $$begin
 begin perform public.community_home();raise exception 'Acceso anónimo';exception when insufficient_privilege then null;end;
 begin perform * from storage.objects; if found then raise exception 'Objetos expuestos';end if;exception when insufficient_privilege then null;end;
end$$;
set local role authenticated;
do $$begin
 begin insert into storage.objects(bucket_id,name) values('rental-evidence','simulacion-privada'); raise exception 'Se permitió subida directa';exception when insufficient_privilege then null;end;
end$$;
do $$declare report_id uuid;
begin
 perform set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000002","app_metadata":{"provider":"google","pilot":true}}',true);
 begin perform public.community_home();raise exception 'Acceso sin invitación';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000001","app_metadata":{"provider":"google","pilot":true}}',true);
 perform public.community_home();
 begin perform public.pilot_admin();raise exception 'Usuario accedió al panel';exception when raise_exception then if sqlerrm<>'Acceso denegado' then raise;end if;end;
 report_id:=public.save_rental(19.415,-99.162,12500,'SIMULACIÓN · Roma · balcón');
 perform public.save_rental(19.433,-99.135,8500,'SIMULACIÓN · Centro · estudio');
 perform public.save_rental(19.348,-99.163,null,'SIMULACIÓN · Coyoacán · precio pendiente');
 perform public.save_rental(19.433,-99.20,23800,'SIMULACIÓN · Polanco · dos habitaciones');
 perform public.save_rental(19.382,-99.16,14500,'SIMULACIÓN · Del Valle · amueblado');
 perform public.save_rental(19.495,-99.125,9600,'SIMULACIÓN · Lindavista · cerca del metro');
 perform public.save_rental(19.360,-99.095,7500,'SIMULACIÓN · Iztapalapa · planta baja');
 perform public.save_rental(19.372,-99.256,17500,'SIMULACIÓN · Santa Fe · estacionamiento');
 if (select count(*) from public.find_rentals(-99.38,19.04,-98.93,19.61,null,null,null,'SIMULACIÓN ·',0))<>8 then raise exception 'Muestra incompleta';end if;
 perform set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000003","app_metadata":{"provider":"google","pilot":true}}',true);
 perform public.cast_signal(report_id,'confirm');
 perform set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000004","app_metadata":{"provider":"google","pilot":true,"role":"admin"}}',true);
 perform public.pilot_admin();
end$$;
-- Exercise versioning through the invite-only wrappers, not the inner functions.
do $$
declare previous jsonb:=public.pilot_admin()->'versions'->0;
declare current_rules jsonb;
begin
 perform public.change_policy('{"witnesses":4,"points":2}', 'Prueba de configuración privada', (previous->>'version')::bigint);
 current_rules:=public.pilot_admin()->'versions'->0;
 if not (current_rules @> '{"witnesses":4,"points":2}'::jsonb) then raise exception 'Reglas no aplicadas'; end if;
 perform public.change_policy('{}','Restaurar piloto privado',(current_rules->>'version')::bigint,(previous->>'version')::bigint);
 current_rules:=public.pilot_admin()->'versions'->0;
 if current_rules->'witnesses' is distinct from previous->'witnesses'
 or current_rules->'points' is distinct from previous->'points' then raise exception 'Restauración incompleta'; end if;
end$$;
reset role;

-- A valid-looking token cannot override live revocation or account status.
do $$
declare member uuid:='30000000-0000-4000-8000-000000000001';
declare scenario text;
begin
 foreach scenario in array array['revoked','banned','unconfirmed','deleted','provider','stale_admin'] loop
  update auth.users set
    banned_until=case when scenario='banned' then now()+interval '1 hour' end,
    deleted_at=case when scenario='deleted' then now() end,
    email_confirmed_at=case when scenario<>'unconfirmed' then now() end,
    raw_app_meta_data=jsonb_build_object('provider',case when scenario='provider' then 'email' else 'google' end,'pilot',scenario<>'revoked','role','user')
  where id=member;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'app_metadata',jsonb_build_object('provider','google','pilot',true,'role',case when scenario='stale_admin' then 'admin' else 'user' end))::text,true);
  set local role authenticated;
  begin
    perform public.community_home();
    raise exception 'Acceso inesperado para %',scenario;
  exception when insufficient_privilege then
    if sqlerrm<>'Invitación requerida' then raise; end if;
  end;
  reset role;
 end loop;
end$$;
