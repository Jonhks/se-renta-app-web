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
reset role;
