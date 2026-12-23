-- Optional, separate from the migration bundle. Run in an explicit transaction.
-- Only an already invited, dedicated synthetic account can own this sample.
do $seed$
declare owner_id uuid; total int;
begin
 perform pg_advisory_xact_lock(76220191);
 if has_function_privilege('anon','public.community_home()','EXECUTE')
    or to_regprocedure('community.require_invite()') is null then
   raise exception 'Se requiere el esquema privado';
 end if;
 select id into strict owner_id from auth.users
 where raw_app_meta_data @> '{"pilot":true,"synthetic_cdmx":true,"provider":"google"}'
 and coalesce(raw_app_meta_data->>'role','user')='user';
 select count(*) into total from community.rental_reports;
 if total<>0 then
   if total=8 and not exists(select from community.rental_reports where author<>owner_id
       or coalesce(description,'') not like 'SIMULACIÓN · %') then return; end if;
   raise exception 'La base ya contiene avisos. Revisar antes de cargar la muestra';
 end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'app_metadata',
   jsonb_build_object('provider','google','pilot',true))::text,true);
 set local role authenticated;
 perform public.save_rental(19.415,-99.162,12500,'SIMULACIÓN · Roma · balcón');
 perform public.save_rental(19.433,-99.135,8500,'SIMULACIÓN · Centro · estudio');
 perform public.save_rental(19.348,-99.163,null,'SIMULACIÓN · Coyoacán · precio pendiente');
 perform public.save_rental(19.433,-99.20,23800,'SIMULACIÓN · Polanco · dos habitaciones');
 perform public.save_rental(19.382,-99.16,14500,'SIMULACIÓN · Del Valle · amueblado');
 perform public.save_rental(19.495,-99.125,9600,'SIMULACIÓN · Lindavista · cerca del metro');
 perform public.save_rental(19.360,-99.095,7500,'SIMULACIÓN · Iztapalapa · planta baja');
 perform public.save_rental(19.372,-99.256,17500,'SIMULACIÓN · Santa Fe · estacionamiento');
 reset role;
 perform set_config('request.jwt.claims','{}',true);
end $seed$;
