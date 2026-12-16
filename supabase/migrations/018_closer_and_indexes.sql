-- 018: indexes the database advisor asked for, and a closer option in prescription_plan
-- (the nearest pharmacy for each medicine, for when the one pharmacy that has everything is far away).
create index if not exists searches_patient_id_idx on public.searches (patient_id);
create index if not exists searches_medicine_id_idx on public.searches (medicine_id);
create index if not exists sessions_user_id_idx on public.sessions (user_id);
create index if not exists alerts_patient_id_idx on public.alerts (patient_id);
create index if not exists reservations_medicine_id_idx on public.reservations (medicine_id);
create index if not exists reservations_photo_id_idx on public.reservations (photo_id);
create index if not exists wrong_stock_reports_patient_id_idx on public.wrong_stock_reports (patient_id);
create index if not exists wrong_stock_reports_pharmacy_id_idx on public.wrong_stock_reports (pharmacy_id);
create index if not exists wrong_stock_reports_medicine_id_idx on public.wrong_stock_reports (medicine_id);
create index if not exists prescription_reads_patient_id_idx on public.prescription_reads (patient_id, at);

-- p_items: [{"medicine_id": 12, "qty": 1, "unit": "pack"}, ...]
create or replace function public.prescription_plan(p_token text, p_items jsonb, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); ar text;
  ids bigint[]; ok bigint[]; left_ids bigint[]; items jsonb; one jsonb; split jsonb := '[]'; closer jsonb := '[]'; missing jsonb; best record;
begin
  select array_agg(distinct (x->>'medicine_id')::bigint) into ids from jsonb_array_elements(coalesce(p_items, '[]')) x
   where x->>'medicine_id' is not null;
  if ids is null then raise exception 'Add at least one medicine.'; end if;
  if array_length(ids, 1) > 15 then raise exception 'A prescription can have up to 15 medicines.'; end if;
  select area into ar from public.users where id = uid;

  -- (pharmacy, medicine) pairs that can be reserved now, with distance
  create temp table if not exists _rx_has (pharmacy_id uuid, medicine_id bigint, km double precision) on commit drop;
  truncate _rx_has;
  insert into _rx_has
  select p.id, s.medicine_id, public._km(p_lat, p_lng, p.lat, p.lng)
    from public.stock s join public.pharmacies p on p.id = s.pharmacy_id join public.medicines m on m.id = s.medicine_id
   where s.medicine_id = any(ids) and m.on_market and s.status in ('available', 'low') and p.status = 'approved';

  select coalesce(array_agg(distinct medicine_id), '{}') into ok from _rx_has;

  select jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength, 'form', m.form,
           'rx_only', m.rx_only, 'price', m.price, 'strips_per_pack', m.strips_per_pack, 'images', m.images, 'name_ar', m.name_ar,
           'on_market', m.on_market, 'found', m.id = any(ok)) order by m.trade_name)
    into items from public.medicines m where m.id = any(ids);

  -- the 3 nearest pharmacies that have everything that can be found
  if array_length(ok, 1) > 0 then
    select coalesce(jsonb_agg(z order by (z->>'distance_km')::numeric), '[]') into one from (
      select jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone, 'hours', p.working_hours,
               'lat', p.lat, 'lng', p.lng, 'distance_km', round(min(h.km)::numeric, 2), 'medicine_ids', to_jsonb(ok)) z
        from _rx_has h join public.pharmacies p on p.id = h.pharmacy_id
       group by p.id having count(distinct h.medicine_id) = array_length(ok, 1)
       order by min(h.km) limit 3) q;
  else one := '[]';
  end if;

  -- no single pharmacy: take the pharmacy that covers most of what is left (nearest first), until all is covered
  if jsonb_array_length(one) = 0 and array_length(ok, 1) > 0 then
    left_ids := ok;
    while array_length(left_ids, 1) > 0 loop
      select h.pharmacy_id, count(distinct h.medicine_id) n, min(h.km) km, array_agg(distinct h.medicine_id) meds into best
        from _rx_has h where h.medicine_id = any(left_ids)
       group by h.pharmacy_id order by count(distinct h.medicine_id) desc, min(h.km) limit 1;
      exit when best.pharmacy_id is null;
      select split || jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone,
               'hours', p.working_hours, 'lat', p.lat, 'lng', p.lng, 'distance_km', round(best.km::numeric, 2),
               'medicine_ids', to_jsonb(best.meds))
        into split from public.pharmacies p where p.id = best.pharmacy_id;
      left_ids := array(select unnest(left_ids) except select unnest(best.meds));
    end loop;
  end if;

  -- the nearest pharmacy for each medicine, grouped: shown when it is much closer than the pharmacy that has everything
  if array_length(ok, 1) > 1 then
    select coalesce(jsonb_agg(g order by (g->>'distance_km')::numeric), '[]') into closer from (
      select jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone, 'hours', p.working_hours,
               'lat', p.lat, 'lng', p.lng, 'distance_km', round(min(n.km)::numeric, 2), 'medicine_ids', jsonb_agg(n.medicine_id)) g
        from (select distinct on (medicine_id) medicine_id, pharmacy_id, km from _rx_has order by medicine_id, km) n
        join public.pharmacies p on p.id = n.pharmacy_id
       group by p.id) q;
  end if;

  -- what can not be found: off the market, or no pharmacy has it; offer the same ingredient and strength
  select coalesce(jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
           'reason', case when m.on_market then 'not_available' else 'off_market' end,
           'alternatives', (select coalesce(jsonb_agg(a order by (a->>'distance_km')::numeric nulls last), '[]') from (
              select jsonb_build_object('id', m2.id, 'trade_name', m2.trade_name, 'strength', m2.strength, 'form', m2.form,
                       'price', m2.price, 'pharmacy_id', near.pharmacy_id, 'pharmacy', near.name,
                       'distance_km', round(near.km::numeric, 2)) a
                from public.medicines m2
                left join lateral (select p.id pharmacy_id, p.name, public._km(p_lat, p_lng, p.lat, p.lng) km
                                     from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                                    where s.medicine_id = m2.id and s.status in ('available', 'low') and p.status = 'approved'
                                    order by 3 limit 1) near on true
               where m2.on_market and m2.id <> m.id and m2.active_ingredient = m.active_ingredient and m2.strength = m.strength
               limit 5) q)
         )), '[]')
    into missing from public.medicines m where m.id = any(ids) and not (m.id = any(ok));

  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)   -- counts in local demand and the shortage report
  select uid, m.id, m.trade_name, ar, p_lat, p_lng, m.id = any(ok) from public.medicines m where m.id = any(ids);

  return jsonb_build_object('items', items, 'all_in_one', one, 'split', split, 'closer', closer, 'missing', missing);
end $$;
grant execute on function public.prescription_plan(text, jsonb, double precision, double precision) to anon, authenticated;
