-- 3.6: a slow-release medicine is not the same as the normal one with the same active ingredient and strength.
create function public._slow(p_trade text, p_pack text) returns boolean language sql immutable as $$
  select coalesce(p_trade, '') ~* '\m(xr|sr|mr|cr|er|xl|pr|la|retard|chrono)\M'
      or coalesce(p_pack, '') ~* '(modified|extended|sustained|prolonged|controlled|slow)[- ]release'
$$;
revoke all on function public._slow(text, text) from public, anon, authenticated;

create or replace function public._alternatives(p_med bigint, p_lat double precision, p_lng double precision, p_radius_km double precision)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(a order by (a->>'pharmacies_nearby')::int desc, (a->>'nearest_km')::numeric nulls last, a->>'trade_name'), '[]')
    from (select jsonb_build_object('id', m.id, 'trade_name', m.trade_name, 'strength', m.strength, 'form', m.form,
                   'name_ar', m.name_ar, 'price', m.price, 'images', m.images, 'rx_only', m.rx_only,
                   'pharmacies_nearby', (select count(*) from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                       where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                         and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km
                         and (p_radius_km < 50 or p.governorate = public._city_of(p_lat, p_lng))),
                   'nearest_name', near.name, 'nearest_km', round(near.km::numeric, 1), 'nearest_gov', near.governorate) a
            from public.medicines m join public.medicines o on o.id = p_med
            left join lateral (select p.name, p.governorate, public._km(p_lat, p_lng, p.lat, p.lng) km
                                 from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                                where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                                order by 3 limit 1) near on true
           where m.on_market and not m.needs_review and not o.needs_review and m.id <> o.id and lower(m.active_ingredient) = lower(o.active_ingredient)
             and public._norm_strength(m.strength) = public._norm_strength(o.strength) and public._route(m.form) = public._route(o.form)
             and public._slow(m.trade_name, m.price_pack) = public._slow(o.trade_name, o.price_pack)
           limit 8) x;
$$;

create or replace function public._other_strengths(p_med bigint, p_lat double precision, p_lng double precision)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(a order by (a->>'distance_km')::numeric nulls last, a->>'trade_name'), '[]')
    from (select jsonb_build_object('id', m.id, 'trade_name', m.trade_name, 'strength', m.strength, 'form', m.form, 'name_ar', m.name_ar,
                   'price', m.price, 'images', m.images, 'pharmacy', near.name, 'governorate', near.governorate,
                   'nearest_name', near.name, 'nearest_gov', near.governorate, 'nearest_km', round(near.km::numeric, 1),
                   'distance_km', round(near.km::numeric, 2), 'pharmacies_nearby', 0) a
            from public.medicines m join public.medicines o on o.id = p_med
            left join lateral (select p.name, p.governorate, public._km(p_lat, p_lng, p.lat, p.lng) km
                                 from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                                where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                                order by 3 limit 1) near on true
           where m.on_market and not m.needs_review and not o.needs_review and m.id <> o.id and lower(m.active_ingredient) = lower(o.active_ingredient)
             and public._norm_strength(m.strength) <> public._norm_strength(o.strength) and public._route(m.form) = public._route(o.form)
             and public._slow(m.trade_name, m.price_pack) = public._slow(o.trade_name, o.price_pack)
           limit 4) x;
$$;

create or replace function public.prescription_plan(p_token text, p_items jsonb, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); ar text; city text := public._city_of(p_lat, p_lng);
  ids bigint[]; ok bigint[]; loc_ok bigint[]; far_ids bigint[]; left_ids bigint[]; items jsonb; one jsonb := '[]'; split jsonb := '[]';
  closer jsonb := '[]'; not_local jsonb := '[]'; far_groups jsonb := '[]'; missing jsonb; best record; mid bigint;
begin
  select array_agg(distinct (x->>'medicine_id')::bigint) into ids from jsonb_array_elements(coalesce(p_items, '[]')) x
   where x->>'medicine_id' is not null;
  if ids is null then raise exception 'Add at least one medicine.'; end if;
  if array_length(ids, 1) > 15 then raise exception 'A prescription can have up to 15 medicines.'; end if;
  select area into ar from public.users where id = uid;

  create temp table if not exists _rx_has (pharmacy_id uuid, medicine_id bigint, km double precision, local boolean) on commit drop;
  truncate _rx_has;
  insert into _rx_has
  select p.id, s.medicine_id, public._km(p_lat, p_lng, p.lat, p.lng), p.governorate = city
    from public.stock s join public.pharmacies p on p.id = s.pharmacy_id join public.medicines m on m.id = s.medicine_id
   where s.medicine_id = any(ids) and m.on_market and not m.needs_review and s.status in ('available', 'low') and p.status = 'approved';

  select coalesce(array_agg(distinct medicine_id), '{}') into ok from _rx_has;
  select coalesce(array_agg(distinct medicine_id), '{}') into loc_ok from _rx_has where local;
  far_ids := array(select unnest(ok) except select unnest(loc_ok));

  select jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength, 'form', m.form,
           'rx_only', m.rx_only, 'price', m.price, 'strips_per_pack', m.strips_per_pack, 'images', m.images, 'name_ar', m.name_ar,
           'on_market', m.on_market, 'found', m.id = any(ok), 'local', m.id = any(loc_ok)) order by m.trade_name)
    into items from public.medicines m where m.id = any(ids);

  -- in the city: one pharmacy with everything, or the fewest pharmacies, or the nearest one for each medicine
  if array_length(loc_ok, 1) > 0 then
    select coalesce(jsonb_agg(public._ph(z.pharmacy_id, z.km, city) || jsonb_build_object('medicine_ids', to_jsonb(loc_ok)) order by z.km), '[]')
      into one from (select h.pharmacy_id, min(h.km) km from _rx_has h where h.local
                      group by h.pharmacy_id having count(distinct h.medicine_id) = array_length(loc_ok, 1) order by 2 limit 3) z;
    if jsonb_array_length(one) = 0 then
      left_ids := loc_ok;
      while array_length(left_ids, 1) > 0 loop
        select h.pharmacy_id, min(h.km) km, array_agg(distinct h.medicine_id) meds into best
          from _rx_has h where h.local and h.medicine_id = any(left_ids)
         group by h.pharmacy_id order by count(distinct h.medicine_id) desc, min(h.km) limit 1;
        exit when best.pharmacy_id is null;
        split := split || (public._ph(best.pharmacy_id, best.km, city) || jsonb_build_object('medicine_ids', to_jsonb(best.meds)));
        left_ids := array(select unnest(left_ids) except select unnest(best.meds));
      end loop;
    end if;
    if array_length(loc_ok, 1) > 1 then
      select coalesce(jsonb_agg(public._ph(g.pharmacy_id, g.km, city) || jsonb_build_object('medicine_ids', g.meds) order by g.km), '[]') into closer
        from (select n.pharmacy_id, min(n.km) km, jsonb_agg(n.medicine_id) meds
                from (select distinct on (medicine_id) medicine_id, pharmacy_id, km from _rx_has where local order by medicine_id, km) n
               group by n.pharmacy_id) g;
    end if;
  end if;

  -- not in the city: the pharmacist's suggestion first, then the same medicine outside the city, nearest first
  if array_length(far_ids, 1) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
             'local_alts', (select coalesce(jsonb_agg(a order by (a->>'distance_km')::numeric), '[]') from (
                 select jsonb_build_object('id', m2.id, 'trade_name', m2.trade_name, 'strength', m2.strength, 'form', m2.form,
                          'price', m2.price, 'images', m2.images, 'pharmacy_id', near.id, 'pharmacy', near.name, 'distance_km', round(near.km::numeric, 2)) a
                   from public.medicines m2
                   join lateral (select p.id, p.name, public._km(p_lat, p_lng, p.lat, p.lng) km
                                   from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                                  where s.medicine_id = m2.id and s.status in ('available', 'low') and p.status = 'approved' and p.governorate = city
                                  order by 3 limit 1) near on true
                  where m2.on_market and not m2.needs_review and not m.needs_review and m2.id <> m.id and lower(m2.active_ingredient) = lower(m.active_ingredient)
                    and public._norm_strength(m2.strength) = public._norm_strength(m.strength) and public._route(m2.form) = public._route(m.form) and public._slow(m2.trade_name, m2.price_pack) = public._slow(m.trade_name, m.price_pack) limit 3) q),
             'far', (select coalesce(jsonb_agg(public._ph(f.pharmacy_id, f.km, city) order by f.km), '[]')
                       from (select pharmacy_id, km from _rx_has where not local and medicine_id = m.id order by km limit 3) f)
           ) order by m.trade_name), '[]')
      into not_local from public.medicines m where m.id = any(far_ids);
    left_ids := far_ids;
    while array_length(left_ids, 1) > 0 loop
      select h.pharmacy_id, min(h.km) km, array_agg(distinct h.medicine_id) meds into best
        from _rx_has h where not h.local and h.medicine_id = any(left_ids)
       group by h.pharmacy_id order by min(h.km), count(distinct h.medicine_id) desc limit 1;
      exit when best.pharmacy_id is null;
      -- the nearest pharmacy outside the city; it also takes every other far medicine it has
      far_groups := far_groups || (public._ph(best.pharmacy_id, best.km, city) || jsonb_build_object('medicine_ids', to_jsonb(best.meds)));
      left_ids := array(select unnest(left_ids) except select unnest(best.meds));
    end loop;
  end if;

  -- found nowhere: turn on an alert for anywhere in Egypt at once (17.1, 40.3)
  foreach mid in array array(select unnest(ids) except select unnest(ok)) loop
    if exists (select 1 from public.medicines where id = mid and on_market and not needs_review)
       and not exists (select 1 from public.alerts where patient_id = uid and medicine_id = mid and active) then
      insert into public.alerts (patient_id, medicine_id, lat, lng, radius_km) values (uid, mid, p_lat, p_lng, 2000);
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
           'reason', case when not m.on_market then 'off_market' when m.needs_review then 'not_checked' else 'not_available' end,
           'alerted', m.on_market and exists (select 1 from public.alerts where patient_id = uid and medicine_id = m.id and active),
           'alternatives', (select coalesce(jsonb_agg(a order by (a->>'distance_km')::numeric nulls last), '[]') from (
              select jsonb_build_object('id', m2.id, 'trade_name', m2.trade_name, 'strength', m2.strength, 'form', m2.form,
                       'price', m2.price, 'pharmacy_id', near.pharmacy_id, 'pharmacy', near.name, 'governorate', near.governorate,
                       'distance_km', round(near.km::numeric, 2)) a
                from public.medicines m2
                left join lateral (select p.id pharmacy_id, p.name, p.governorate, public._km(p_lat, p_lng, p.lat, p.lng) km
                                     from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                                    where s.medicine_id = m2.id and s.status in ('available', 'low') and p.status = 'approved'
                                    order by (p.governorate <> city), 4 limit 1) near on true
               where m2.on_market and not m2.needs_review and not m.needs_review and m2.id <> m.id and lower(m2.active_ingredient) = lower(m.active_ingredient)
                 and public._norm_strength(m2.strength) = public._norm_strength(m.strength) and public._route(m2.form) = public._route(m.form) and public._slow(m2.trade_name, m2.price_pack) = public._slow(m.trade_name, m.price_pack)
               limit 5) q),
           'other_strengths', public._other_strengths(m.id, p_lat, p_lng))), '[]')
    into missing from public.medicines m where m.id = any(ids) and not (m.id = any(ok));

  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)
  select uid, m.id, m.trade_name, ar, p_lat, p_lng, m.id = any(loc_ok) from public.medicines m where m.id = any(ids);

  return jsonb_build_object('items', items, 'all_in_one', one, 'split', split, 'closer', closer, 'not_local', not_local,
                            'far_groups', far_groups, 'missing', missing, 'city', city);
end $$;

