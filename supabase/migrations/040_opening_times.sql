-- 2.5: real opening times. The 2 hours of a pickup count only while the pharmacy is open.
-- 2.6: a rejected pharmacist corrects the registration and sends it again.
-- closes <= opens means that the pharmacy closes after midnight. The same time twice means 24 hours. The night belongs to the day it started in.
alter table public.pharmacies add column opens time, add column closes time,
  add column closed_days int[] not null default '{}' check (closed_days <@ array[0, 1, 2, 3, 4, 5, 6]);      -- 0 = Sunday, as extract(dow)
update public.pharmacies set opens = '00:00', closes = '00:00' where working_hours ~* '^\s*24\s*h';
update public.pharmacies set opens = regexp_replace(trim(split_part(working_hours, '-', 1)), '^(\d+)\s*([ap]m)$', '\1:00 \2', 'i')::time,
       closes = regexp_replace(trim(split_part(working_hours, '-', 2)), '^(\d+)\s*([ap]m)$', '\1:00 \2', 'i')::time
 where working_hours ~* '^\s*(1[0-2]|0?[1-9])(:[0-5][0-9])?\s*[ap]m\s*-\s*(1[0-2]|0?[1-9])(:[0-5][0-9])?\s*[ap]m\s*$';
-- any other old text stays only a text: the times are unknown, and the order works as before (2 hours on the clock)

alter table public.reservations add column pickup_by timestamptz;                -- the last minute of a pickup
update public.reservations set pickup_by = accepted_at + interval '2 hours' where fulfil = 'pickup' and accepted_at is not null;

create function public._hours_text(p_opens time, p_closes time, p_closed int[]) returns text
language sql stable set search_path = public as $$
  select case when p_opens = p_closes then '24 hours'
              else replace(to_char(date '2000-01-01' + p_opens, 'FMHH12:MI AM') || ' - ' || to_char(date '2000-01-01' + p_closes, 'FMHH12:MI AM'), ':00', '') end
      || coalesce(', closed ' || (select string_agg((array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[d + 1], ', ' order by d)
                                    from unnest(p_closed) d), '')
$$;

-- the next opening windows of a pharmacy that did not end yet
create function public._windows(p public.pharmacies, p_at timestamptz) returns table (s timestamptz, e timestamptz)
language sql stable set search_path = public as $$
  select (d + p.opens) at time zone 'Africa/Cairo', (d + p.closes + case when p.closes <= p.opens then interval '1 day' else interval '0' end) at time zone 'Africa/Cairo'
    from generate_series((p_at at time zone 'Africa/Cairo')::date - 1, (p_at at time zone 'Africa/Cairo')::date + 15, interval '1 day') g(d)
   where p.opens is not null and p.closes is not null and not extract(dow from d)::int = any (p.closed_days)
     and (d + p.closes + case when p.closes <= p.opens then interval '1 day' else interval '0' end) at time zone 'Africa/Cairo' > p_at
   order by 1
$$;

-- the moment when 2 hours of opening time are over
create function public._pickup_by(p public.pharmacies, p_at timestamptz) returns timestamptz
language plpgsql stable set search_path = public as $$
declare w record; need interval := interval '2 hours'; a timestamptz; last timestamptz;
begin
  for w in select * from public._windows(p, p_at) loop
    a := greatest(w.s, p_at);
    if w.e - a >= need then return a + need; end if;
    need := need - (w.e - a); last := w.e;
  end loop;
  return coalesce(last, p_at + interval '2 hours');
end $$;

-- {open, until}: until = when it closes, or when it opens. null = the times are not known. until null = it never closes.
create function public._open_state(p public.pharmacies, p_at timestamptz default now()) returns jsonb
language plpgsql stable set search_path = public as $$
declare w record; ends timestamptz;
begin
  if p.opens is null or p.closes is null then return null; end if;
  if p.opens = p.closes and p.closed_days = '{}' then return jsonb_build_object('open', true, 'until', null); end if;
  for w in select * from public._windows(p, p_at) loop
    if ends is null and w.s > p_at then return jsonb_build_object('open', false, 'until', w.s); end if;
    if ends is not null and w.s > ends then exit; end if;                        -- 24 hours: the next day follows without a gap
    ends := w.e;
  end loop;
  return jsonb_build_object('open', true, 'until', ends);
end $$;

-- the deadline is written once, when the order is accepted. A later change of the opening times does not move it.
create function public._set_pickup_by() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.fulfil = 'pickup' and new.status = 'accepted' and new.accepted_at is not null then
    new.pickup_by := (select public._pickup_by(p, new.accepted_at) from public.pharmacies p where p.id = new.pharmacy_id);
  end if;
  return new;
end $$;
create trigger set_pickup_by before insert or update of accepted_at, status on public.reservations for each row execute function public._set_pickup_by();

create function public._pickup_text(p_order uuid) returns text
language sql stable set search_path = public as $$
  select case when pickup_by is null or pickup_by <= accepted_at + interval '2 hours' then 'Please pick it up within 2 hours.'
              else 'Please pick it up before ' || to_char(pickup_by at time zone 'Africa/Cairo', 'DD/MM HH12:MI AM') || '.' end
    from public.reservations where id = p_order
$$;

create function public._check_hours(p_opens text, p_closes text, p_closed_days int[]) returns void
language plpgsql immutable set search_path = public as $$
begin
  if coalesce(p_opens, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_closes, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or not coalesce(p_closed_days, '{}') <@ array[0, 1, 2, 3, 4, 5, 6] then raise exception 'Write the opening times of the pharmacy.'; end if;
  if coalesce(p_closed_days, '{}') @> array[0, 1, 2, 3, 4, 5, 6] then raise exception 'The pharmacy must open at least one day a week.'; end if;
end $$;

create function public.set_opening_times(p_token text, p_opens text, p_closes text, p_closed_days int[])
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); h text;
begin
  perform public._check_hours(p_opens, p_closes, p_closed_days);
  update public.pharmacies set opens = p_opens::time, closes = p_closes::time, closed_days = array(select distinct unnest(coalesce(p_closed_days, '{}')) order by 1),
         working_hours = public._hours_text(p_opens::time, p_closes::time, array(select distinct unnest(coalesce(p_closed_days, '{}'))))
   where owner_id = uid returning working_hours into h;
  if h is null then raise exception 'No pharmacy is linked to this account.'; end if;
  return jsonb_build_object('ok', true, 'hours', h);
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

create or replace function public.decide(p_token text, p_id uuid, p_accept boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); r public.reservations; code text; mname text; pname text;
begin
  select r2.* into r from public.reservations r2 join public.pharmacies p on p.id = r2.pharmacy_id
   where r2.id = p_id and p.owner_id = uid and r2.status = 'waiting';
  if not found then raise exception 'This reservation is not waiting for a decision.'; end if;
  select trade_name into mname from public.medicines where id = r.medicine_id;
  select name into pname from public.pharmacies where id = r.pharmacy_id;
  if p_accept then                                                             -- 11.2 AcceptDecision.apply
    code := public._order_code(r.pharmacy_id);                -- 10.2 makePickupCode
    update public.reservations set status = 'accepted', pickup_code = code, accepted_at = now() where id = p_id;
    perform public._notify(r.patient_id, 'Reservation accepted',                -- 10.1
      pname || ' accepted your reservation of ' || mname || '. Pickup code: ' || code || '. ' || public._pickup_text(p_id));
  else                                                                         -- 11.3 RejectDecision.apply
    if coalesce(trim(p_reason), '') = '' then raise exception 'Please write the reason of the rejection.'; end if;
    update public.reservations set status = 'rejected', reject_reason = p_reason, closed_at = now() where id = p_id;
    perform public._notify(r.patient_id, 'Reservation rejected', pname || ' rejected your reservation of ' || mname || '. Reason: ' || p_reason);
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public._demo_autoreply()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare r record; code text; n int := 0;
begin
  for r in select rv.id, rv.patient_id, p.name pname, m.trade_name mname, p.id pharmacy
             from public.reservations rv
             join public.pharmacies p on p.id = rv.pharmacy_id join public.users u on u.id = p.owner_id
             join public.medicines m on m.id = rv.medicine_id
            where rv.status = 'waiting' and rv.created_at < now() - interval '40 seconds'
              and public._is_demo(u.phone) and u.phone <> '01000000002'
            for update of rv skip locked loop
    code := public._order_code(r.pharmacy);
    update public.reservations set status = 'accepted', pickup_code = code, accepted_at = now() where id = r.id;
    perform public._notify(r.patient_id, 'Reservation accepted',
      r.pname || ' accepted your reservation of ' || r.mname || '. Pickup code: ' || code || '. ' || public._pickup_text(r.id));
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

create or replace function public.expire_old()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; r record; h int; mname text; pname text; owner uuid;
begin
  for r in update public.reservations set status = 'expired', closed_at = now()
            where id in (select id from public.reservations
                          where (status = 'accepted' and fulfil = 'pickup' and pickup_by < now())
                             or (status = 'accepted' and fulfil = 'delivery' and accepted_at < now() - interval '24 hours')
                             or (status = 'accepted' and fulfil = 'shipping' and accepted_at < now() - interval '48 hours')
                             or (status = 'waiting' and created_at < now() - interval '24 hours') for update skip locked)
           returning id, patient_id, pharmacy_id, medicine_id, fulfil, accepted_at loop
    perform public._give_back(r.id);
    if r.fulfil = 'pickup' and r.accepted_at is not null then
      perform public._notify(r.patient_id, 'Reservation expired', 'You did not pick up your reservation in time.');
    else
      h := case when r.fulfil = 'shipping' then 48 else 24 end;
      select trade_name into mname from public.medicines where id = r.medicine_id;
      select p.name, p.owner_id into pname, owner from public.pharmacies p where p.id = r.pharmacy_id;
      perform public._notify(r.patient_id, 'Order ended', 'Your order of ' || mname || ' ended, because ' || pname || ' did not send it in ' || h
        || ' hours. You paid nothing. Please order from another pharmacy.');
      perform public._notify(owner, 'Order ended', 'The order of ' || mname || ' ended, because it was not sent in ' || h || ' hours. The amount is back in your stock.');
    end if;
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
            'governorate', p.governorate, 'ship_days', r.ship_days,
            'packs', r.packs, 'unit', r.unit, 'status', r.status, 'fulfil', r.fulfil, 'delivery_address', r.delivery_address,
            'delivery_fee', r.delivery_fee,
            'total', r.items_total + coalesce(r.delivery_fee, 0),
            'pickup_code', case when r.status in ('accepted', 'on_the_way') then r.pickup_code end, 'reason', r.reject_reason,
            'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.pickup_by - now()) / 60)) end, 'pickup_by', r.pickup_by)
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
            'fulfil', r.fulfil, 'delivery_address', r.delivery_address, 'delivery_fee', r.delivery_fee, 'total', r.items_total + coalesce(r.delivery_fee, 0), 'patient_city', r.ship_to,
            'ship_days', r.ship_days, 'photo', ph2.image,
            'hours_left', case when r.status = 'accepted' and r.fulfil <> 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + case when r.fulfil = 'shipping' then interval '48 hours' else interval '24 hours' end - now()) / 3600)) end,
            'late', r.status = 'on_the_way' and coalesce(r.out_at, r.accepted_at) < now() - make_interval(days => public._late_days(r.fulfil, r.ship_days)), 'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.pickup_by - now()) / 60)) end, 'pickup_by', r.pickup_by)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
    left join public.prescription_photos ph2 on ph2.id = r.photo_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted', 'on_the_way')), '[]');
end $$;

create or replace function public._ph(p_id uuid, p_km double precision, p_city text)
returns jsonb language sql
 STABLE
 SET search_path TO 'public'
AS $$
  select jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone, 'hours', p.working_hours, 'open', public._open_state(p),
           'lat', p.lat, 'lng', p.lng, 'delivers', p.delivers, 'delivery_fee', p.delivery_fee, 'delivery_km', p.delivery_km,
           'distance_km', round(p_km::numeric, 2), 'governorate', p.governorate, 'governorate_ar', g.name_ar,
           'outside', p.governorate <> p_city,
           'ship_fee', case when p.governorate <> p_city then public._ship_fee(p_km) end,
           'ship_days', case when p.governorate <> p_city then public._ship_days(p_km) end)
    from public.pharmacies p left join public.governorates g on g.name = p.governorate where p.id = p_id;
$$;

create or replace function public.search_medicine(p_token text, p_query text, p_lat double precision, p_lng double precision, p_radius_km double precision DEFAULT 5, p_medicine bigint DEFAULT NULL::bigint)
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
             'hours', p.working_hours, 'open', public._open_state(p), 'lat', p.lat, 'lng', p.lng, 'status', s.status, 'updated_at', s.updated_at,
             'quantity', s.quantity, 'strips', s.strips, 'delivers', p.delivers, 'delivery_fee', p.delivery_fee, 'delivery_km', p.delivery_km,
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
      select coalesce(jsonb_agg(public._ph(f.id, f.km, city) || jsonb_build_object('status', f.status, 'quantity', f.quantity, 'strips', f.strips, 'updated_at', f.updated_at)
               order by f.km), '[]') into farther
        from (select p.id, s.status, s.quantity, s.strips, s.updated_at, public._km(p_lat, p_lng, p.lat, p.lng) km
                from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
               where s.medicine_id = med.id and s.status in ('available', 'low') and p.status = 'approved'
               order by 6 limit 6) f;
    end if;
  end if;
  return jsonb_build_object('medicine', to_jsonb(med), 'results', results, 'alternatives', alts, 'farther', farther,
                            'other_strengths', others, 'city', city);
end $$;

create or replace function public.my_pharmacy(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); r jsonb;
begin
  select to_jsonb(p) - 'license_image' || jsonb_build_object('has_license', coalesce(p.license_image, '') <> '') into r from public.pharmacies p where owner_id = uid;
  return r;
end $$;

create or replace function public.pending_pharmacies(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'area', p.area,
            'phone', p.phone, 'hours', p.working_hours, 'last_reason', p.reject_reason, 'owner', u.full_name, 'owner_phone', u.phone,
            'lat', p.lat, 'lng', p.lng, 'license', p.license_image, 'created_at', p.created_at) order by p.created_at)
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.status = 'pending' and (u.phone_verified or u.email_verified)), '[]');
end $$;

drop function public.register_pharmacy(text, text, text, text, text, text, text, text, double precision, double precision, text, text);
create or replace function public.register_pharmacy(p_owner_name text, p_phone text, p_password text, p_name text, p_address text, p_pharmacy_phone text, p_area text, p_lat double precision, p_lng double precision, p_license text, p_email text, p_opens text, p_closes text, p_closed_days int[])
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; mail text := public._email(p_email);
begin                                                                          -- 4.1 - 4.3
  if coalesce(trim(p_owner_name), '') = '' then raise exception 'Write your name.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_address), '') = '' then raise exception 'Write the name of the pharmacy and its address.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  if coalesce(p_phone, '') !~ '^01[0-9]{9}$' then raise exception 'The phone number must be 11 digits and start with 01.'; end if;
  perform public._check_hours(p_opens, p_closes, p_closed_days);
  if p_lat is null or p_lng is null then raise exception 'Please pin the pharmacy location on the map.'; end if;
  if coalesce(p_license, '') !~ '^data:image/(jpeg|png|webp);base64,' or length(p_license) > 4000000 then
    raise exception 'Please upload a copy of the pharmacy license.';
  end if;
  perform public._free_phone(p_phone);
  insert into public.users (full_name, phone, area, role, pass_hash, email)
  values (trim(p_owner_name), p_phone, p_area, 'pharmacist', crypt(p_password, gen_salt('bf')), mail) returning id into uid;
  insert into public.pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, license_image, opens, closes, closed_days)
  values (uid, trim(p_name), trim(p_address), p_pharmacy_phone, public._hours_text(p_opens::time, p_closes::time, coalesce(p_closed_days, '{}')), p_area, p_lat, p_lng, p_license,
          p_opens::time, p_closes::time, coalesce(p_closed_days, '{}'));
  return public._new_code(p_phone, 'verify', mail);
end $$;
revoke all on function public.register_pharmacy(text, text, text, text, text, text, text, double precision, double precision, text, text, text, text, int[]) from public, anon, authenticated;
grant execute on function public.register_pharmacy(text, text, text, text, text, text, text, double precision, double precision, text, text, text, text, int[]) to service_role;

-- 2.6: the same account sends a corrected registration. No new photo = the old one stays.
create function public.resubmit_pharmacy(p_token text, p_name text, p_address text, p_pharmacy_phone text, p_area text, p_lat double precision, p_lng double precision,
  p_opens text, p_closes text, p_closed_days int[], p_license text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph public.pharmacies;
begin
  select * into ph from public.pharmacies where owner_id = uid for update;
  if ph.id is null or ph.status <> 'rejected' then raise exception 'This registration is not rejected, so it can not be sent again.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_address), '') = '' then raise exception 'Write the name of the pharmacy and its address.'; end if;
  perform public._check_hours(p_opens, p_closes, p_closed_days);
  if p_lat is null or p_lng is null then raise exception 'Please pin the pharmacy location on the map.'; end if;
  if (coalesce(p_license, '') = '' and coalesce(ph.license_image, '') = '')
     or (coalesce(p_license, '') <> '' and (p_license !~ '^data:image/(jpeg|png|webp);base64,' or length(p_license) > 4000000)) then
    raise exception 'Please upload a copy of the pharmacy license.';
  end if;
  update public.pharmacies set status = 'pending', name = trim(p_name), address = trim(p_address), phone = p_pharmacy_phone, area = p_area, lat = p_lat, lng = p_lng,
         opens = p_opens::time, closes = p_closes::time, closed_days = coalesce(p_closed_days, '{}'),
         working_hours = public._hours_text(p_opens::time, p_closes::time, coalesce(p_closed_days, '{}')),
         license_image = coalesce(nullif(p_license, ''), license_image), created_at = now()      -- the reason stays, so the admin sees why it was rejected
   where id = ph.id;
  update public.users set area = p_area where id = uid;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public._hours_text(time, time, int[]), public._windows(public.pharmacies, timestamptz), public._pickup_by(public.pharmacies, timestamptz),
  public._open_state(public.pharmacies, timestamptz), public._set_pickup_by(), public._pickup_text(uuid), public._check_hours(text, text, int[]) from public, anon, authenticated;
revoke all on function public.set_opening_times(text, text, text, int[]) from public, anon, authenticated;
grant execute on function public.set_opening_times(text, text, text, int[]) to anon, authenticated;
revoke all on function public.resubmit_pharmacy(text, text, text, text, text, double precision, double precision, text, text, int[], text) from public, anon, authenticated;
grant execute on function public.resubmit_pharmacy(text, text, text, text, text, double precision, double precision, text, text, int[], text) to anon, authenticated;
