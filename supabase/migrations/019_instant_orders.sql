-- 019: orders are confirmed at once (no waiting for the pharmacist), with pickup by code or delivery to the patient,
-- the patient types the amount, and the chosen search location is kept for the account.

-- delivery settings of each pharmacy
alter table public.pharmacies add column if not exists delivers boolean not null default true;
alter table public.pharmacies add column if not exists delivery_fee numeric(8,2) not null default 20;
alter table public.pharmacies add column if not exists delivery_km numeric(5,1) not null default 7;
-- sample pharmacies: fee by district, so the demo shows different fees
update public.pharmacies p set delivery_fee = 15 + (abs(hashtext(p.name)) % 3) * 5
 where exists (select 1 from public.users u where u.id = p.owner_id and public._is_demo(u.phone));

-- how the order reaches the patient
alter table public.reservations add column if not exists fulfil text not null default 'pickup';
alter table public.reservations add column if not exists delivery_address text;
alter table public.reservations add column if not exists delivery_fee numeric(8,2);
alter table public.reservations add column if not exists out_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reservations_fulfil_check') then
    alter table public.reservations add constraint reservations_fulfil_check check (fulfil in ('pickup', 'delivery'));
  end if;
end $$;

-- the search location the patient chose last (a district, or their current location)
alter table public.users add column if not exists loc_where text;
alter table public.users add column if not exists loc_lat double precision;
alter table public.users add column if not exists loc_lng double precision;
alter table public.users add column if not exists loc_label text;

create or replace function public.save_location(p_token text, p_where text, p_lat double precision, p_lng double precision, p_label text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  if p_lat not between 30.9 and 31.5 or p_lng not between 29.4 and 30.3 then
    raise exception 'This place is outside Alexandria.';
  end if;
  update public.users set loc_where = left(p_where, 40), loc_lat = p_lat, loc_lng = p_lng, loc_label = left(p_label, 160) where id = u.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_location(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  return jsonb_build_object('where', u.loc_where, 'lat', u.loc_lat, 'lng', u.loc_lng, 'label', u.loc_label);
end $$;

-- place an order: confirmed at once, with a 4-digit code
create or replace function public.place_order(p_token text, p_pharmacy uuid, p_medicine bigint, p_qty integer, p_photo text,
  p_unit text default 'pack', p_fulfil text default 'pickup', p_address text default null,
  p_lat double precision default null, p_lng double precision default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); s public.stock; ph public.pharmacies; m public.medicines;
  pid uuid; rid uuid; code text; unit text := coalesce(nullif(p_unit, ''), 'pack'); fulfil text := coalesce(nullif(p_fulfil, ''), 'pickup');
  most int; fee numeric; how text;
begin
  select * into ph from public.pharmacies where id = p_pharmacy and status = 'approved';
  select * into s from public.stock where pharmacy_id = p_pharmacy and medicine_id = p_medicine;
  if ph.id is null or s.status is null or s.status = 'out' then raise exception 'This medicine is not available in this pharmacy.'; end if;
  select * into m from public.medicines where id = p_medicine;
  if unit not in ('pack', 'strip') then raise exception 'Choose pack or strip.'; end if;
  if unit = 'strip' and m.strips_per_pack is null then raise exception 'This medicine is sold as a whole pack only.'; end if;
  -- the most one patient can take: 10 packs or 30 strips, and never more than the pharmacy has
  most := case when unit = 'strip' then 30 else 10 end;
  if coalesce(s.quantity, 0) > 0 then
    most := least(most, case when unit = 'strip' then s.quantity * m.strips_per_pack else s.quantity end);
  end if;
  if p_qty is null or p_qty < 1 then raise exception 'Write how many you need.'; end if;
  if p_qty > most then
    raise exception '%', 'You can order up to ' || most || case when unit = 'strip' then ' strips' else ' packs' end || ' of this medicine here.';
  end if;
  if m.rx_only and coalesce(p_photo, '') = '' then raise exception 'This medicine needs a prescription photo.'; end if;
  if fulfil not in ('pickup', 'delivery') then raise exception 'Choose pickup or delivery.'; end if;
  if fulfil = 'delivery' then
    if not ph.delivers then raise exception 'This pharmacy does not deliver.'; end if;
    if coalesce(trim(p_address), '') = '' then raise exception 'Write the delivery address.'; end if;
    if p_lat is not null and public._km(p_lat, p_lng, ph.lat, ph.lng) > ph.delivery_km then
      raise exception '%', 'This pharmacy delivers within ' || ph.delivery_km || ' km only. Choose pickup or a nearer pharmacy.';
    end if;
    fee := ph.delivery_fee;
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
                                   fulfil, delivery_address, delivery_fee)
  values (uid, p_pharmacy, p_medicine, p_qty, unit, pid, 'accepted', code, now(), fulfil, nullif(trim(p_address), ''), fee)
  returning id into rid;
  how := case when fulfil = 'delivery' then 'delivery to ' || trim(p_address) else 'pickup' end;
  perform public._notify(ph.owner_id, 'New order',
    p_qty || ' ' || unit || case when p_qty > 1 then 's' else '' end || ' of ' || m.trade_name || ' ' || m.strength || ', ' || how || '.');
  perform public._notify(uid, 'Order confirmed', case when fulfil = 'delivery'
    then ph.name || ' is preparing your order of ' || m.trade_name || ' for delivery. Give the code ' || code || ' to the delivery person.'
    else ph.name || ' is keeping ' || m.trade_name || ' for you. Pickup code: ' || code || '. Please pick it up within 2 hours.' end);
  return jsonb_build_object('id', rid, 'status', 'accepted', 'code', code);
end $$;
grant execute on function public.place_order(text, uuid, bigint, integer, text, text, text, text, double precision, double precision) to anon, authenticated;

-- the old reserve() keeps working and now confirms at once too
create or replace function public.reserve(p_token text, p_pharmacy uuid, p_medicine bigint, p_packs integer, p_photo text, p_unit text default 'pack')
returns jsonb language sql security definer set search_path = public, extensions as $$
  select public.place_order(p_token, p_pharmacy, p_medicine, p_packs, p_photo, p_unit, 'pickup', null, null, null);
$$;

-- pharmacist: the delivery left the pharmacy
create or replace function public.send_out(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); pat uuid; mname text; pname text;
begin
  update public.reservations r set status = 'on_the_way', out_at = now()
    from public.pharmacies p
   where p.id = r.pharmacy_id and p.owner_id = uid and r.id = p_id and r.status = 'accepted' and r.fulfil = 'delivery'
  returning r.patient_id, (select trade_name from public.medicines where id = r.medicine_id), p.name into pat, mname, pname;
  if pat is null then raise exception 'This order is not waiting to be sent.'; end if;
  perform public._notify(pat, 'On the way', 'Your order of ' || mname || ' left ' || pname || ' and is on the way to you.');
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.send_out(text, uuid) to anon, authenticated;

-- pharmacist: cancel an order that can not be given (for example the last pack was sold), with the reason
create or replace function public.cancel_order(p_token text, p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); pat uuid; mname text; pname text;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please write the reason.'; end if;
  update public.reservations r set status = 'rejected', reject_reason = trim(p_reason), closed_at = now()
    from public.pharmacies p
   where p.id = r.pharmacy_id and p.owner_id = uid and r.id = p_id and r.status in ('waiting', 'accepted', 'on_the_way')
  returning r.patient_id, (select trade_name from public.medicines where id = r.medicine_id), p.name into pat, mname, pname;
  if pat is null then raise exception 'This order can not be cancelled.'; end if;
  perform public._notify(pat, 'Order cancelled', pname || ' cancelled your order of ' || mname || '. Reason: ' || trim(p_reason));
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.cancel_order(text, uuid, text) to anon, authenticated;

-- pharmacist: the patient (or the delivery person) gives the code -> picked up or delivered
create or replace function public.confirm_pickup(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); rid uuid; pat uuid; how text;
begin
  perform public.expire_old();
  update public.reservations r set status = case when r.fulfil = 'delivery' then 'delivered' else 'picked_up' end, closed_at = now()
    from public.pharmacies p
   where p.id = r.pharmacy_id and p.owner_id = uid and r.status in ('accepted', 'on_the_way') and r.pickup_code = trim(p_code)
  returning r.id, r.patient_id, r.fulfil into rid, pat, how;
  if rid is null then raise exception 'No open order has this code.'; end if;
  perform public._notify(pat, case when how = 'delivery' then 'Delivered' else 'Picked up' end,
    case when how = 'delivery' then 'Thank you. Your order was delivered.' else 'Thank you. Your reservation was picked up.' end);
  return jsonb_build_object('ok', true, 'id', rid, 'fulfil', how);
end $$;

-- patient can cancel until the delivery leaves the pharmacy
create or replace function public.cancel_reservation(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin
  update public.reservations set status = 'cancelled', closed_at = now()
   where id = p_id and patient_id = uid and status in ('waiting', 'accepted');
  if not found then raise exception 'This reservation can not be cancelled.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- only pickups expire after 2 hours; deliveries are closed by the code at the door
create or replace function public.expire_old()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; r record;
begin
  for r in update public.reservations set status = 'expired', closed_at = now()
            where status = 'accepted' and fulfil = 'pickup' and accepted_at < now() - interval '2 hours' returning patient_id loop
    perform public._notify(r.patient_id, 'Reservation expired', 'You did not pick up your reservation within 2 hours.');
    n := n + 1;
  end loop;
  update public.alerts set active = false where active and expires_at < now();
  return n;
end $$;

create or replace function public.my_reservations(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin
  perform public.expire_old();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'pharmacy', p.name, 'pharmacy_id', p.id, 'address', p.address, 'pharmacy_phone', p.phone, 'lat', p.lat, 'lng', p.lng,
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
            'fulfil', r.fulfil, 'delivery_address', r.delivery_address, 'delivery_fee', r.delivery_fee,
            'photo', ph2.image, 'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
    left join public.prescription_photos ph2 on ph2.id = r.photo_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted', 'on_the_way')), '[]');
end $$;

-- search results also say if the pharmacy delivers, the fee, and how many it has
create or replace function public.search_medicine(p_token text, p_query text, p_lat double precision, p_lng double precision,
  p_radius_km double precision default 5, p_medicine bigint default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); med public.medicines; results jsonb; alts jsonb; ar text; q text := trim(coalesce(p_query, ''));
begin
  if q = '' and p_medicine is null then raise exception 'Please write the medicine name.'; end if;
  if p_medicine is not null then
    select * into med from public.medicines where id = p_medicine and on_market;
  end if;
  if med.id is null then
    select * into med from public.medicines
     where on_market and (trade_name ilike q || '%' or active_ingredient ilike q || '%' or trade_name ilike '%' || q || '%'
        or name_ar like '%' || q || '%')
     order by (lower(trade_name) = lower(q)) desc, (name_ar = q) desc, (trade_name ilike q || '%') desc,
              (form in ('Tablets', 'Capsules')) desc, trade_name, id
     limit 1;
  end if;
  if q = '' then q := med.trade_name; end if;
  select area into ar from public.users where id = uid;
  if med.id is null then
    insert into public.searches (patient_id, query, area, lat, lng, found) values (uid, q, ar, p_lat, p_lng, false);
    return jsonb_build_object('medicine', null, 'results', '[]'::jsonb, 'alternatives', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(x order by (x->>'distance_km')::numeric), '[]') into results from (
    select jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone,
             'hours', p.working_hours, 'lat', p.lat, 'lng', p.lng, 'status', s.status, 'updated_at', s.updated_at,
             'quantity', s.quantity, 'delivers', p.delivers, 'delivery_fee', p.delivery_fee, 'delivery_km', p.delivery_km,
             'distance_km', round(public._km(p_lat, p_lng, p.lat, p.lng)::numeric, 2),
             'outdated', (select max(updated_at) from public.stock where pharmacy_id = p.id) < now() - interval '48 hours') x
      from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
     where s.medicine_id = med.id and s.status in ('available', 'low') and p.status = 'approved'
       and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km) q2;
  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)
  values (uid, med.id, q, ar, p_lat, p_lng, jsonb_array_length(results) > 0);
  alts := '[]';
  if jsonb_array_length(results) = 0 then
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
             'form', m.form, 'pharmacies_nearby', (select count(*) from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
               where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                 and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km))), '[]')
      into alts from public.medicines m
     where m.on_market and m.active_ingredient = med.active_ingredient and m.strength = med.strength and m.id <> med.id;
  end if;
  return jsonb_build_object('medicine', to_jsonb(med), 'results', results, 'alternatives', alts);
end $$;

-- sample pharmacies: deliveries leave after 1 minute and arrive after 4 more minutes (demo only; El Shifa stays manual)
create or replace function public._demo_autoreply()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare r record; code text; n int := 0;
begin
  for r in select rv.id, rv.patient_id, p.name pname, m.trade_name mname, s.status sstatus
             from public.reservations rv
             join public.pharmacies p on p.id = rv.pharmacy_id join public.users u on u.id = p.owner_id
             join public.medicines m on m.id = rv.medicine_id
             left join public.stock s on s.pharmacy_id = rv.pharmacy_id and s.medicine_id = rv.medicine_id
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
              and rv.status = 'accepted' and rv.fulfil = 'delivery' and rv.accepted_at < now() - interval '1 minute'
           returning rv.patient_id, p.name pname, (select trade_name from public.medicines where id = rv.medicine_id) mname loop
    perform public._notify(r.patient_id, 'On the way', 'Your order of ' || r.mname || ' left ' || r.pname || ' and is on the way to you.');
    n := n + 1;
  end loop;
  for r in update public.reservations rv set status = 'delivered', closed_at = now()
             from public.pharmacies p, public.users u
            where p.id = rv.pharmacy_id and u.id = p.owner_id and public._is_demo(u.phone) and u.phone <> '01000000002'
              and rv.status = 'on_the_way' and rv.out_at < now() - interval '4 minutes'
           returning rv.patient_id loop
    perform public._notify(r.patient_id, 'Delivered', 'Thank you. Your order was delivered.');
    n := n + 1;
  end loop;
  return n;
end $$;

grant execute on function public.save_location(text, text, double precision, double precision, text) to anon, authenticated;
grant execute on function public.my_location(text) to anon, authenticated;
