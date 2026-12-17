-- Index both sides of the spatial join. Compute identity once and project only the current page.
create index reports_by_property on community.rental_reports(property) where active;
create index report_feed on community.rental_reports(created_at desc,id) where active;
create or replace function public.find_rentals(w float8,s float8,e float8,n float8,low_price int,high_price int,signal_filter text,keywords text,page_index int)
returns table(id uuid,lat float8,lng float8,price int,description text,created_at timestamptz,expires_at timestamptz,state text,mine text,owned boolean)
language sql stable security definer set search_path=pg_catalog,community,extensions,pg_temp as $$
 with page as materialized (
   select r.id,p.point,r.price,r.description,r.created_at,r.expires_at,r.state,r.author
   from properties p join states r on p.id=r.property
   where r.active and r.expires_at>now() and r.state<>'red'
   and p.point && st_makeenvelope(w,s,e,n,4326)
   and (low_price is null or r.price>=low_price) and (high_price is null or r.price<=high_price)
   and (signal_filter is null or r.state=signal_filter)
   and strpos(lower(coalesce(r.description,'')),lower(left(trim(coalesce(keywords,'')),80)))>0
   order by r.created_at desc,r.id limit 51 offset least(10000,greatest(0,page_index))*50
 )
 select r.id,round(st_y(r.point)::numeric,3)::float8,round(st_x(r.point)::numeric,3)::float8,r.price,r.description,r.created_at,r.expires_at,r.state,v.kind::text,r.author=(select auth.uid())
 from page r left join rental_votes v on v.report=r.id and v.voter=(select auth.uid())
 order by r.created_at desc,r.id
$$;
