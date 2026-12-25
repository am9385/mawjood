-- 3.1: a medicine that came from the web can be seen with its note, but until the admin checks it nobody can order it,
-- it is never suggested instead of another medicine, and nothing is suggested instead of it (its active ingredient is not checked).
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
           limit 4) x;
$$;

create or replace function public.lookup_hint(p_token text, p_query text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); ing text; words text[]; w1 text := lower(split_part(trim(p_query), ' ', 1));
begin
  select substring(note from 'ingredient: (.+)$') into ing from public.medicine_lookups
   where note like '%ingredient: %'
     and (lower(query) = lower(trim(p_query)) or (length(w1) >= 4 and lower(split_part(query, ' ', 1)) = w1))
   order by (lower(query) = lower(trim(p_query))) desc, at desc limit 1;
  if ing is null then return jsonb_build_object('active_ingredient', null, 'same', '[]'::jsonb); end if;
  words := array[lower(trim(split_part(ing, '+', 1)))];
  if lower(ing) ~ 'sea ?water|sodium chloride|saline' then words := words || array['sodium chloride', 'sea water', 'seawater', 'saline']; end if;
  if lower(ing) ~ 'acetaminophen|paracetamol' then words := words || array['paracetamol', 'acetaminophen']; end if;
  if lower(ing) ~ 'salbutamol|albuterol' then words := words || array['salbutamol', 'albuterol']; end if;
  return jsonb_build_object('active_ingredient', ing, 'same', (select coalesce(jsonb_agg(m.id order by m.trade_name), '[]') from (
      select id, trade_name from public.medicines m
       where on_market and not needs_review and exists (select 1 from unnest(words) w where length(w) >= 4 and lower(m.active_ingredient) like '%' || w || '%')
       order by trade_name limit 4) m));
end $$;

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
                    and public._norm_strength(m2.strength) = public._norm_strength(m.strength) and public._route(m2.form) = public._route(m.form) limit 3) q),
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
                 and public._norm_strength(m2.strength) = public._norm_strength(m.strength) and public._route(m2.form) = public._route(m.form)
               limit 5) q),
           'other_strengths', public._other_strengths(m.id, p_lat, p_lng))), '[]')
    into missing from public.medicines m where m.id = any(ids) and not (m.id = any(ok));

  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)
  select uid, m.id, m.trade_name, ar, p_lat, p_lng, m.id = any(loc_ok) from public.medicines m where m.id = any(ids);

  return jsonb_build_object('items', items, 'all_in_one', one, 'split', split, 'closer', closer, 'not_local', not_local,
                            'far_groups', far_groups, 'missing', missing, 'city', city);
end $$;

create or replace function public.place_order(p_token text, p_pharmacy uuid, p_medicine bigint, p_qty integer, p_photo text, p_unit text DEFAULT 'pack'::text, p_fulfil text DEFAULT 'pickup'::text, p_address text DEFAULT NULL::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); s public.stock; ph public.pharmacies; m public.medicines;
  pid uuid; rid uuid; code text; unit text := coalesce(nullif(p_unit, ''), 'pack'); fulfil text := coalesce(nullif(p_fulfil, ''), 'pickup');
  most int; opened int := 0; total numeric; fee numeric; how text; km double precision; days int; shipto text;
begin
  select * into ph from public.pharmacies where id = p_pharmacy and status = 'approved';
  select * into s from public.stock where pharmacy_id = p_pharmacy and medicine_id = p_medicine for update;
  if ph.id is null or s.status is null or s.status = 'out' then raise exception 'This medicine is not available in this pharmacy.'; end if;
  select * into m from public.medicines where id = p_medicine;
  if not m.on_market then raise exception 'This medicine is not available in this pharmacy.'; end if;
  if m.needs_review then raise exception 'Our team is still checking this medicine, so it can not be ordered yet.'; end if;
  if unit not in ('pack', 'strip') then raise exception 'Choose pack or strip.'; end if;
  if unit = 'strip' and m.strips_per_pack is null then raise exception 'This medicine is sold as a whole pack only.'; end if;
  most := case when unit = 'strip' then least(30, s.quantity * m.strips_per_pack + s.strips) else least(10, s.quantity) end;
  if p_qty is null or p_qty < 1 then raise exception 'Write how many you need.'; end if;
  if most = 0 then raise exception 'Only single strips are left here.'; end if;
  if p_qty > most then
    raise exception '%', 'You can order up to ' || most || case when unit = 'strip' then ' strips' else ' packs' end || ' of this medicine here.';
  end if;
  if m.rx_only and coalesce(p_photo, '') = '' then raise exception 'This medicine needs a prescription photo.'; end if;
  if fulfil not in ('pickup', 'delivery', 'shipping') then raise exception 'Choose pickup, delivery or shipping.'; end if;
  if p_lat is not null then km := public._km(p_lat, p_lng, ph.lat, ph.lng); shipto := public._city_of(p_lat, p_lng); end if;
  if fulfil = 'delivery' then
    if km is null then raise exception 'Choose your place first, so we can check the distance.'; end if;
    if not ph.delivers then raise exception 'This pharmacy does not deliver.'; end if;
    if coalesce(trim(p_address), '') = '' then raise exception 'Write the delivery address.'; end if;
    if km > ph.delivery_km then
      raise exception '%', 'This pharmacy delivers within ' || ph.delivery_km || ' km only. Choose pickup or a nearer pharmacy.';
    end if;
    fee := public._delivery_fee(km);
  elsif fulfil = 'shipping' then
    if shipto is null or ph.governorate = shipto then raise exception 'This pharmacy is in your city. Choose pickup or delivery.'; end if;
    if coalesce(trim(p_address), '') = '' then raise exception 'Write the address to ship to.'; end if;
    fee := public._ship_fee(km); days := public._ship_days(km);
  end if;
  if exists (select 1 from public.reservations where patient_id = uid and pharmacy_id = p_pharmacy and medicine_id = p_medicine
             and status in ('waiting', 'accepted', 'on_the_way')) then
    raise exception 'You already have an open order for this medicine in this pharmacy.';
  end if;
  if (select count(*) from public.reservations where patient_id = uid and status in ('waiting', 'accepted', 'on_the_way')) >= 20 then
    raise exception 'You have 20 open orders. Finish or cancel one first.';
  end if;
  if coalesce(p_photo, '') <> '' then
    insert into public.prescription_photos (image) values (p_photo) returning id into pid;
  end if;
  code := public._order_code(p_pharmacy);
  if unit = 'strip' then                                                        -- loose strips first, then open packs
    opened := ceil(greatest(0, p_qty - s.strips)::numeric / m.strips_per_pack);
    s.quantity := s.quantity - opened; s.strips := s.strips + opened * m.strips_per_pack - p_qty;
    total := round(m.price / m.strips_per_pack * p_qty, 2);
  else
    s.quantity := s.quantity - p_qty; total := round(m.price * p_qty, 2);
  end if;
  update public.stock set quantity = s.quantity, strips = s.strips,               -- updated_at stays: only the pharmacist confirms the stock
         status = case when s.quantity = 0 and s.strips = 0 then 'out' else status end,
         before_out = case when s.quantity = 0 and s.strips = 0 then status end
   where pharmacy_id = p_pharmacy and medicine_id = p_medicine;
  insert into public.reservations (patient_id, pharmacy_id, medicine_id, packs, unit, photo_id, status, pickup_code, accepted_at,
                                   fulfil, delivery_address, delivery_fee, ship_days, ship_to, held, opened, items_total)
  values (uid, p_pharmacy, p_medicine, p_qty, unit, pid, 'accepted', code, now(), fulfil, nullif(trim(p_address), ''), fee,
          days, case when fulfil = 'shipping' then shipto end, true, opened, total)
  returning id into rid;
  how := case fulfil when 'delivery' then 'delivery to ' || trim(p_address)
                     when 'shipping' then 'shipping to ' || trim(p_address) || ', ' || shipto else 'pickup' end;
  perform public._notify(ph.owner_id, 'New order',
    p_qty || ' ' || unit || case when p_qty > 1 then 's' else '' end || ' of ' || m.trade_name || ' ' || m.strength || ', ' || how || '.');
  perform public._notify(uid, 'Order confirmed', case fulfil
    when 'delivery' then ph.name || ' is preparing your order of ' || m.trade_name || ' for delivery. Give the code ' || code || ' to the delivery person.'
    when 'shipping' then ph.name || ' (' || ph.governorate || ') is preparing your order of ' || m.trade_name || '. It arrives in '
                         || days || case when days = 1 then ' day' else ' days' end || '. Give the code ' || code || ' to the courier.'
    else ph.name || ' is keeping ' || m.trade_name || ' for you. Pickup code: ' || code || '. ' || public._pickup_text(rid) end);
  return jsonb_build_object('id', rid, 'status', 'accepted', 'code', code, 'fee', fee, 'ship_days', days);
end $$;

create or replace function public._send_alerts(p_pharmacy uuid, p_medicine bigint)
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare a record; n int := 0; p public.pharmacies; mname text;
begin                                                                          -- 17.2
  select * into p from public.pharmacies where id = p_pharmacy and status = 'approved';
  if not found then return 0; end if;
  select trade_name into mname from public.medicines where id = p_medicine and not needs_review;
  if mname is null then return 0; end if;                                      -- not checked yet: save_medicine sends them later
  for a in select * from public.alerts where medicine_id = p_medicine and active and expires_at > now()
             and public._km(lat, lng, p.lat, p.lng) <= radius_km loop
    perform public._notify(a.patient_id, mname || ' is available', mname || ' is now available at ' || p.name || ', ' || p.address
      || ' (' || round(public._km(a.lat, a.lng, p.lat, p.lng)::numeric, 1) || ' km from you).');
    update public.alerts set active = false, sent_at = now() where id = a.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.save_medicine(p_token text, p_id bigint, p_trade text, p_active text, p_strength text, p_form text, p_rx boolean, p_category text DEFAULT NULL::text, p_name_ar text DEFAULT NULL::text, p_images jsonb DEFAULT NULL::jsonb, p_price numeric DEFAULT NULL::numeric, p_price_pack text DEFAULT NULL::text, p_strips integer DEFAULT NULL::integer)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare nid bigint; was boolean;
begin
  perform public._need(p_token, 'admin');
  if coalesce(trim(p_trade), '') = '' or coalesce(trim(p_active), '') = '' or coalesce(trim(p_strength), '') = '' then
    raise exception 'Trade name, active ingredient and strength are required.';
  end if;
  if p_images is not null and (jsonb_typeof(p_images) <> 'array' or jsonb_array_length(p_images) > 6) then
    raise exception 'Up to 6 photos.';
  end if;
  if p_price is not null and p_price <= 0 then raise exception 'The price must be more than 0.'; end if;
  if p_strips is not null and (p_strips < 2 or p_strips > 20) then raise exception 'Strips in a pack must be from 2 to 20, or empty.'; end if;
  if p_id is null then
    insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only, category, name_ar, images, price, price_pack,
                                  price_year, price_source, strips_per_pack)
    values (trim(p_trade), trim(p_active), trim(p_strength), coalesce(p_form, 'Tablets'), coalesce(p_rx, false),
            nullif(trim(p_category), ''), nullif(trim(p_name_ar), ''), coalesce(p_images, '[]'::jsonb), p_price, nullif(trim(p_price_pack), ''),
            case when p_price is not null then to_char(now(), 'YYYY-MM-DD') end, case when p_price is not null then 'Set by the admin' end, p_strips)
    returning id into nid;
  else
    select needs_review into was from public.medicines where id = p_id;
    update public.medicines set trade_name = trim(p_trade), active_ingredient = trim(p_active), strength = trim(p_strength),
           form = p_form, rx_only = p_rx, category = nullif(trim(p_category), ''), name_ar = nullif(trim(p_name_ar), ''),
           images = coalesce(p_images, images),
           price_year = case when p_price is distinct from price and p_price is not null then to_char(now(), 'YYYY-MM-DD') else price_year end,
           price_source = case when p_price is distinct from price and p_price is not null then 'Set by the admin' else price_source end,
           price = coalesce(p_price, price), price_pack = coalesce(nullif(trim(p_price_pack), ''), price_pack),
           strips_per_pack = p_strips, needs_review = false
     where id = p_id returning id into nid;
    if was then                                                                -- checked now: tell the patients who wait for it
      perform public._send_alerts(s.pharmacy_id, nid) from public.stock s where s.medicine_id = nid and s.status in ('available', 'low');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
exception when unique_violation then
  raise exception 'This medicine is already in the catalog.';
end $$;

