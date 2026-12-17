-- 029: the pharmacist's suggestion first, then the same medicine in other cities, nearest first, with shipping
-- (US-38, US-39, US-40), and the active ingredient of a medicine we could not confirm (US-41).

alter table public.reservations add column if not exists ship_to text;

-- one pharmacy as the app needs it, with its governorate and, outside the patient's city, the shipping fee and days
create or replace function public._ph(p_id uuid, p_km double precision, p_city text)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone, 'hours', p.working_hours,
           'lat', p.lat, 'lng', p.lng, 'delivers', p.delivers, 'delivery_fee', p.delivery_fee, 'delivery_km', p.delivery_km,
           'distance_km', round(p_km::numeric, 2), 'governorate', p.governorate, 'governorate_ar', g.name_ar,
           'outside', p.governorate <> p_city,
           'ship_fee', case when p.governorate <> p_city then public._ship_fee(p_km) end,
           'ship_days', case when p.governorate <> p_city then public._ship_days(p_km) end)
    from public.pharmacies p left join public.governorates g on g.name = p.governorate where p.id = p_id;
$$;

-- 8.1, 38.1: same active ingredient and strength; "near" means in the search distance and in the patient's city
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
           where m.on_market and m.id <> o.id and lower(m.active_ingredient) = lower(o.active_ingredient)
             and public._norm_strength(m.strength) = public._norm_strength(o.strength)
           limit 8) x;
$$;

-- 38.3: same active ingredient, another strength (the doctor must agree, the dose changes)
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
           where m.on_market and m.id <> o.id and lower(m.active_ingredient) = lower(o.active_ingredient)
             and public._norm_strength(m.strength) <> public._norm_strength(o.strength)
           limit 4) x;
$$;

-- 6.1, 6.2, 8.1, 38.1, 38.2: search in the patient's city; when nobody near has it, the pharmacist's suggestion,
-- the same medicine farther away (nearest first, other governorates with shipping) and other strengths
create or replace function public.search_medicine(p_token text, p_query text, p_lat double precision, p_lng double precision,
  p_radius_km double precision default 5, p_medicine bigint default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); med public.medicines; results jsonb; alts jsonb := '[]'; farther jsonb := '[]';
  others jsonb := '[]'; ar text; q text := trim(coalesce(p_query, '')); city text := public._city_of(p_lat, p_lng);
begin
  if q = '' and p_medicine is null then raise exception 'Please write the medicine name.'; end if;
  if p_medicine is not null then
    select * into med from public.medicines where id = p_medicine and (on_market or not auto_added);
  end if;
  if med.id is null then
    select * into med from public.medicines
     where on_market and (trade_name ilike q || '%' or active_ingredient ilike q || '%' or trade_name ilike '%' || q || '%'
        or name_ar like '%' || q || '%')
     order by (lower(trade_name) = lower(q)) desc, (name_ar = q) desc, (trade_name ilike q || '%') desc,
              (form in ('Tablets', 'Capsules')) desc, trade_name, id
     limit 1;
  end if;
  if med.id is null then
    select * into med from public.medicines
     where not on_market and not auto_added and (trade_name ilike q || '%' or trade_name ilike '%' || q || '%' or name_ar like '%' || q || '%')
     order by (lower(trade_name) = lower(q)) desc, trade_name, id limit 1;
  end if;
  if q = '' then q := med.trade_name; end if;
  select area into ar from public.users where id = uid;
  if med.id is null then
    insert into public.searches (patient_id, query, area, lat, lng, found) values (uid, q, ar, p_lat, p_lng, false);
    return jsonb_build_object('medicine', null, 'results', '[]'::jsonb, 'alternatives', '[]'::jsonb, 'city', city);
  end if;
  select coalesce(jsonb_agg(x order by (x->>'distance_km')::numeric), '[]') into results from (
    select jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone,
             'hours', p.working_hours, 'lat', p.lat, 'lng', p.lng, 'status', s.status, 'updated_at', s.updated_at,
             'quantity', s.quantity, 'delivers', p.delivers, 'delivery_fee', p.delivery_fee, 'delivery_km', p.delivery_km,
             'governorate', p.governorate, 'distance_km', round(public._km(p_lat, p_lng, p.lat, p.lng)::numeric, 2),
             'outdated', (select max(updated_at) from public.stock where pharmacy_id = p.id) < now() - interval '48 hours') x
      from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
     where med.on_market and s.medicine_id = med.id and s.status in ('available', 'low') and p.status = 'approved'
       and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km
       and (p_radius_km < 50 or p.governorate = city)) q2;
  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)
  values (uid, med.id, q, ar, p_lat, p_lng, jsonb_array_length(results) > 0);
  if jsonb_array_length(results) = 0 then
    alts := public._alternatives(med.id, p_lat, p_lng, p_radius_km);
    others := public._other_strengths(med.id, p_lat, p_lng);
    if med.on_market then
      select coalesce(jsonb_agg(public._ph(f.id, f.km, city) || jsonb_build_object('status', f.status, 'quantity', f.quantity, 'updated_at', f.updated_at)
               order by f.km), '[]') into farther
        from (select p.id, s.status, s.quantity, s.updated_at, public._km(p_lat, p_lng, p.lat, p.lng) km
                from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
               where s.medicine_id = med.id and s.status in ('available', 'low') and p.status = 'approved'
               order by 5 limit 6) f;
    end if;
  end if;
  return jsonb_build_object('medicine', to_jsonb(med), 'results', results, 'alternatives', alts, 'farther', farther,
                            'other_strengths', others, 'city', city);
end $$;

-- 9.1 - 9.4, 39.1 - 39.3: order; shipping is for a pharmacy in another governorate
create or replace function public.place_order(p_token text, p_pharmacy uuid, p_medicine bigint, p_qty integer, p_photo text,
  p_unit text default 'pack', p_fulfil text default 'pickup', p_address text default null,
  p_lat double precision default null, p_lng double precision default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); s public.stock; ph public.pharmacies; m public.medicines;
  pid uuid; rid uuid; code text; unit text := coalesce(nullif(p_unit, ''), 'pack'); fulfil text := coalesce(nullif(p_fulfil, ''), 'pickup');
  most int; fee numeric; how text; km double precision; days int; shipto text;
begin
  select * into ph from public.pharmacies where id = p_pharmacy and status = 'approved';
  select * into s from public.stock where pharmacy_id = p_pharmacy and medicine_id = p_medicine;
  if ph.id is null or s.status is null or s.status = 'out' then raise exception 'This medicine is not available in this pharmacy.'; end if;
  select * into m from public.medicines where id = p_medicine;
  if unit not in ('pack', 'strip') then raise exception 'Choose pack or strip.'; end if;
  if unit = 'strip' and m.strips_per_pack is null then raise exception 'This medicine is sold as a whole pack only.'; end if;
  most := case when unit = 'strip' then 30 else 10 end;
  if coalesce(s.quantity, 0) > 0 then
    most := least(most, case when unit = 'strip' then s.quantity * m.strips_per_pack else s.quantity end);
  end if;
  if p_qty is null or p_qty < 1 then raise exception 'Write how many you need.'; end if;
  if p_qty > most then
    raise exception '%', 'You can order up to ' || most || case when unit = 'strip' then ' strips' else ' packs' end || ' of this medicine here.';
  end if;
  if m.rx_only and coalesce(p_photo, '') = '' then raise exception 'This medicine needs a prescription photo.'; end if;
  if fulfil not in ('pickup', 'delivery', 'shipping') then raise exception 'Choose pickup, delivery or shipping.'; end if;
  if p_lat is not null then km := public._km(p_lat, p_lng, ph.lat, ph.lng); shipto := public._city_of(p_lat, p_lng); end if;
  if fulfil = 'delivery' then
    if not ph.delivers then raise exception 'This pharmacy does not deliver.'; end if;
    if coalesce(trim(p_address), '') = '' then raise exception 'Write the delivery address.'; end if;
    if km is not null and km > ph.delivery_km then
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
  if coalesce(p_photo, '') <> '' then
    insert into public.prescription_photos (image) values (p_photo) returning id into pid;
  end if;
  code := lpad((floor(random() * 10000))::int::text, 4, '0');
  insert into public.reservations (patient_id, pharmacy_id, medicine_id, packs, unit, photo_id, status, pickup_code, accepted_at,
                                   fulfil, delivery_address, delivery_fee, ship_days, ship_to)
  values (uid, p_pharmacy, p_medicine, p_qty, unit, pid, 'accepted', code, now(), fulfil, nullif(trim(p_address), ''), fee,
          days, case when fulfil = 'shipping' then shipto end)
  returning id into rid;
  how := case fulfil when 'delivery' then 'delivery to ' || trim(p_address)
                     when 'shipping' then 'shipping to ' || trim(p_address) || ', ' || shipto else 'pickup' end;
  perform public._notify(ph.owner_id, 'New order',
    p_qty || ' ' || unit || case when p_qty > 1 then 's' else '' end || ' of ' || m.trade_name || ' ' || m.strength || ', ' || how || '.');
  perform public._notify(uid, 'Order confirmed', case fulfil
    when 'delivery' then ph.name || ' is preparing your order of ' || m.trade_name || ' for delivery. Give the code ' || code || ' to the delivery person.'
    when 'shipping' then ph.name || ' (' || ph.governorate || ') is preparing your order of ' || m.trade_name || '. It arrives in '
                         || days || case when days = 1 then ' day' else ' days' end || '. Give the code ' || code || ' to the courier.'
    else ph.name || ' is keeping ' || m.trade_name || ' for you. Pickup code: ' || code || '. Please pick it up within 2 hours.' end);
  return jsonb_build_object('id', rid, 'status', 'accepted', 'code', code, 'fee', fee, 'ship_days', days);
end $$;

create or replace function public.send_out(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); pat uuid; mname text; pname text; how text; days int;
begin
  update public.reservations r set status = 'on_the_way', out_at = now()
    from public.pharmacies p
   where p.id = r.pharmacy_id and p.owner_id = uid and r.id = p_id and r.status = 'accepted' and r.fulfil in ('delivery', 'shipping')
  returning r.patient_id, (select trade_name from public.medicines where id = r.medicine_id), p.name, r.fulfil, r.ship_days
       into pat, mname, pname, how, days;
  if pat is null then raise exception 'This order is not waiting to be sent.'; end if;
  perform public._notify(pat, case when how = 'shipping' then 'Shipped' else 'On the way' end,
    case when how = 'shipping' then 'Your order of ' || mname || ' was shipped from ' || pname || '. It arrives in '
         || coalesce(days, 1) || case when coalesce(days, 1) = 1 then ' day.' else ' days.' end
    else 'Your order of ' || mname || ' left ' || pname || ' and is on the way to you.' end);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.confirm_pickup(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); rid uuid; pat uuid; how text;
begin
  perform public.expire_old();
  update public.reservations r set status = case when r.fulfil in ('delivery', 'shipping') then 'delivered' else 'picked_up' end, closed_at = now()
    from public.pharmacies p
   where p.id = r.pharmacy_id and p.owner_id = uid and r.status in ('accepted', 'on_the_way') and r.pickup_code = trim(p_code)
  returning r.id, r.patient_id, r.fulfil into rid, pat, how;
  if rid is null then raise exception 'No open order has this code.'; end if;
  perform public._notify(pat, case when how = 'pickup' then 'Picked up' else 'Delivered' end,
    case when how = 'pickup' then 'Thank you. Your reservation was picked up.' else 'Thank you. Your order was delivered.' end);
  return jsonb_build_object('ok', true, 'id', rid, 'fulfil', how);
end $$;

-- demo pharmacies answer by themselves; a shipped order stays "shipped" (it takes days)
create or replace function public._demo_autoreply()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare r record; code text; n int := 0;
begin
  for r in select rv.id, rv.patient_id, p.name pname, m.trade_name mname
             from public.reservations rv
             join public.pharmacies p on p.id = rv.pharmacy_id join public.users u on u.id = p.owner_id
             join public.medicines m on m.id = rv.medicine_id
            where rv.status = 'waiting' and rv.created_at < now() - interval '40 seconds'
              and public._is_demo(u.phone) and u.phone <> '01000000002'
            for update of rv skip locked loop
    code := lpad((floor(random() * 10000))::int::text, 4, '0');
    update public.reservations set status = 'accepted', pickup_code = code, accepted_at = now() where id = r.id;
    perform public._notify(r.patient_id, 'Reservation accepted',
      r.pname || ' accepted your reservation of ' || r.mname || '. Pickup code: ' || code || '. Please pick it up within 2 hours.');
    n := n + 1;
  end loop;
  for r in update public.reservations rv set status = 'on_the_way', out_at = now()
             from public.pharmacies p, public.users u
            where p.id = rv.pharmacy_id and u.id = p.owner_id and public._is_demo(u.phone) and u.phone <> '01000000002'
              and rv.status = 'accepted' and rv.fulfil in ('delivery', 'shipping') and rv.accepted_at < now() - interval '1 minute'
           returning rv.patient_id, rv.fulfil, rv.ship_days, p.name pname, (select trade_name from public.medicines where id = rv.medicine_id) mname loop
    perform public._notify(r.patient_id, case when r.fulfil = 'shipping' then 'Shipped' else 'On the way' end,
      case when r.fulfil = 'shipping' then 'Your order of ' || r.mname || ' was shipped from ' || r.pname || '. It arrives in '
           || coalesce(r.ship_days, 1) || case when coalesce(r.ship_days, 1) = 1 then ' day.' else ' days.' end
      else 'Your order of ' || r.mname || ' left ' || r.pname || ' and is on the way to you.' end);
    n := n + 1;
  end loop;
  for r in update public.reservations rv set status = 'delivered', closed_at = now()
             from public.pharmacies p, public.users u
            where p.id = rv.pharmacy_id and u.id = p.owner_id and public._is_demo(u.phone) and u.phone <> '01000000002'
              and rv.status = 'on_the_way' and rv.fulfil = 'delivery' and rv.out_at < now() - interval '4 minutes'
           returning rv.patient_id loop
    perform public._notify(r.patient_id, 'Delivered', 'Thank you. Your order was delivered.');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.my_reservations(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin
  perform public.expire_old();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'pharmacy', p.name, 'pharmacy_id', p.id, 'address', p.address, 'pharmacy_phone', p.phone, 'lat', p.lat, 'lng', p.lng,
            'governorate', p.governorate, 'ship_days', r.ship_days,
            'packs', r.packs, 'unit', r.unit, 'status', r.status, 'fulfil', r.fulfil, 'delivery_address', r.delivery_address,
            'delivery_fee', r.delivery_fee,
            'total', case when m.price is null then null else round(
                 (case when r.unit = 'strip' and m.strips_per_pack is not null then m.price / m.strips_per_pack else m.price end) * r.packs
                 + coalesce(r.delivery_fee, 0), 2) end,
            'pickup_code', case when r.status in ('accepted', 'on_the_way') then r.pickup_code end, 'reason', r.reject_reason,
            'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at desc)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.pharmacies p on p.id = r.pharmacy_id
   where r.patient_id = uid), '[]');
end $$;

create or replace function public.pending_requests(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin
  perform public.expire_old();
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'rx_only', m.rx_only, 'packs', r.packs, 'unit', r.unit, 'status', r.status, 'patient', u.full_name, 'patient_phone', u.phone,
            'fulfil', r.fulfil, 'delivery_address', r.delivery_address, 'delivery_fee', r.delivery_fee, 'patient_city', r.ship_to,
            'ship_days', r.ship_days, 'photo', ph2.image, 'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
    left join public.prescription_photos ph2 on ph2.id = r.photo_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted', 'on_the_way')), '[]');
end $$;

-- 9.6, 40.1 - 40.3: the plan of a prescription. Medicines found in the patient's city first; for the others the
-- pharmacist's suggestion (same ingredient and strength in the city), then the nearest pharmacies outside the city
-- with shipping; a medicine found nowhere gets its alternatives, other strengths and an alert that is turned on at once.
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
   where s.medicine_id = any(ids) and m.on_market and s.status in ('available', 'low') and p.status = 'approved';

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
                  where m2.on_market and m2.id <> m.id and lower(m2.active_ingredient) = lower(m.active_ingredient)
                    and public._norm_strength(m2.strength) = public._norm_strength(m.strength) limit 3) q),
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
    if exists (select 1 from public.medicines where id = mid and on_market)
       and not exists (select 1 from public.alerts where patient_id = uid and medicine_id = mid and active) then
      insert into public.alerts (patient_id, medicine_id, lat, lng, radius_km) values (uid, mid, p_lat, p_lng, 2000);
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
           'reason', case when m.on_market then 'not_available' else 'off_market' end,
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
               where m2.on_market and m2.id <> m.id and lower(m2.active_ingredient) = lower(m.active_ingredient)
                 and public._norm_strength(m2.strength) = public._norm_strength(m.strength)
               limit 5) q),
           'other_strengths', public._other_strengths(m.id, p_lat, p_lng))), '[]')
    into missing from public.medicines m where m.id = any(ids) and not (m.id = any(ok));

  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)
  select uid, m.id, m.trade_name, ar, p_lat, p_lng, m.id = any(loc_ok) from public.medicines m where m.id = any(ids);

  return jsonb_build_object('items', items, 'all_in_one', one, 'split', split, 'closer', closer, 'not_local', not_local,
                            'far_groups', far_groups, 'missing', missing, 'city', city);
end $$;

-- 41.1, 41.2: what a medicine we could not confirm is made of (the web lookup saved it), and the medicines in
-- our list with the same active ingredient, also under its other common names
create or replace function public.lookup_hint(p_token text, p_query text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); ing text; words text[];
begin
  select substring(note from 'ingredient: (.+)$') into ing from public.medicine_lookups
   where lower(query) = lower(trim(p_query)) and note like '%ingredient: %' order by at desc limit 1;
  if ing is null then return jsonb_build_object('active_ingredient', null, 'same', '[]'::jsonb); end if;
  words := array[lower(trim(split_part(ing, '+', 1)))];
  if lower(ing) ~ 'sea ?water|sodium chloride|saline' then words := words || array['sodium chloride', 'sea water', 'seawater', 'saline']; end if;
  if lower(ing) ~ 'acetaminophen|paracetamol' then words := words || array['paracetamol', 'acetaminophen']; end if;
  if lower(ing) ~ 'salbutamol|albuterol' then words := words || array['salbutamol', 'albuterol']; end if;
  return jsonb_build_object('active_ingredient', ing, 'same', (select coalesce(jsonb_agg(m.id order by m.trade_name), '[]') from (
      select id, trade_name from public.medicines m
       where on_market and exists (select 1 from unnest(words) w where length(w) >= 4 and lower(m.active_ingredient) like '%' || w || '%')
       order by trade_name limit 4) m));
end $$;
grant execute on function public.lookup_hint(text, text) to anon, authenticated;
