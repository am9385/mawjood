-- 2.1: an order holds its amount in the stock, and a cancelled or expired order gives it back.
-- 2.2: the price is saved on the order.  2.3: the 4-digit code is unique among the open orders of the pharmacy.
-- 2.7: a delivery needs the place of the patient.
--
-- The stock of a medicine = whole packs (quantity) + single strips from opened packs (strips). It is what is free to sell:
-- the amount of the open orders is already taken out. before_out = the status before an order took the last piece
-- (null when the pharmacist wrote "out" himself: then a cancelled order does not open it again).
alter table public.stock add column strips int not null default 0 check (strips >= 0),
  add column before_out text check (before_out in ('available', 'low'));
update public.stock set status = 'out' where status <> 'out' and quantity = 0;    -- "available" with nothing on the shelf can not hold an order
update public.stock set quantity = 0 where status = 'out' and quantity > 0;
alter table public.stock add constraint stock_has_amount check ((status = 'out') = (quantity = 0 and strips = 0));

alter table public.reservations add column held boolean not null default false,   -- its amount is out of the stock now
  add column opened int not null default 0,                                       -- packs that were opened for its strips
  add column items_total numeric;                                                 -- price of the medicine when it was ordered, without the delivery
update public.reservations r set items_total = round((case when r.unit = 'strip' and m.strips_per_pack is not null then m.price / m.strips_per_pack else m.price end) * r.packs, 2)
  from public.medicines m where m.id = r.medicine_id;

-- a free 4-digit code of this pharmacy. The lock makes two orders of the same second wait for each other.
create function public._order_code(p_pharmacy uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  perform pg_advisory_xact_lock(hashtext('order code ' || p_pharmacy));
  select lpad(g::text, 4, '0') into c from generate_series(0, 9999) g
   where not exists (select 1 from public.reservations r where r.pharmacy_id = p_pharmacy and r.status in ('accepted', 'on_the_way')
                     and r.pickup_code = lpad(g::text, 4, '0'))
   order by gen_random_bytes(4) limit 1;
  if c is null then raise exception 'This pharmacy has too many open orders now. Try again later.'; end if;
  return c;
end $$;

-- old open orders with the same code: the newer one gets a new code and its patient is told
do $$
declare r record; c text;
begin
  for r in select x.id, x.patient_id, x.pharmacy_id, m.trade_name from public.reservations x join public.medicines m on m.id = x.medicine_id
            where x.status in ('accepted', 'on_the_way') and exists (select 1 from public.reservations o where o.pharmacy_id = x.pharmacy_id
              and o.status in ('accepted', 'on_the_way') and o.pickup_code = x.pickup_code and (o.created_at, o.id) < (x.created_at, x.id)) loop
    c := public._order_code(r.pharmacy_id);
    update public.reservations set pickup_code = c where id = r.id;
    perform public._notify(r.patient_id, 'New order code', 'The code of your order of ' || r.trade_name || ' changed. The new code is ' || c || '.');
  end loop;
end $$;
create unique index one_open_code on public.reservations (pharmacy_id, pickup_code) where status in ('accepted', 'on_the_way');

-- puts the amount of a cancelled or expired order back, once
create function public._give_back(p_order uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare r public.reservations; s public.stock; spp int; t int; k int;
begin
  update public.reservations set held = false where id = p_order and held returning * into r;
  if not found then return; end if;
  select * into s from public.stock where pharmacy_id = r.pharmacy_id and medicine_id = r.medicine_id for update;
  if not found or (s.status = 'out' and s.before_out is null) then return; end if;
  if r.unit = 'strip' then
    select strips_per_pack into spp from public.medicines where id = r.medicine_id;
    t := s.strips + r.packs;
    k := case when spp is null then 0 else least(r.opened, t / spp) end;          -- packs that were opened only on paper are whole again
    s.quantity := s.quantity + k; s.strips := t - k * coalesce(spp, 0);
  else
    s.quantity := s.quantity + r.packs;
  end if;
  update public.stock set quantity = s.quantity, strips = s.strips, status = coalesce(before_out, status), before_out = null
   where pharmacy_id = r.pharmacy_id and medicine_id = r.medicine_id;
  if s.status = 'out' then perform public._send_alerts(r.pharmacy_id, r.medicine_id); end if;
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
    else ph.name || ' is keeping ' || m.trade_name || ' for you. Pickup code: ' || code || '. Please pick it up within 2 hours.' end);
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
      pname || ' accepted your reservation of ' || mname || '. Pickup code: ' || code || '. Please pick it up within 2 hours.');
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

-- the sample pharmacies also fill the shelves that the demo orders emptied
create or replace function public._demo_refresh_stock()
returns void language sql security definer set search_path = public as $$
  update public.stock s
     set updated_at = now() - make_interval(hours => (case when p.name = 'Smouha Pharmacy' and s.medicine_id % 4 = 0 then 60
                                                          else 3 + (abs(hashtext(p.name)) % 7 * 11 + s.medicine_id * 5) % 37 end)::int)
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.id = s.pharmacy_id and public._is_demo(u.phone) and s.updated_at < now() - interval '40 hours';
  update public.stock s set status = s.before_out, before_out = null, quantity = 10, strips = 0
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.id = s.pharmacy_id and public._is_demo(u.phone) and s.status = 'out' and s.before_out is not null;
$$;

drop function public.cancel_order(text, uuid, text);
create or replace function public.cancel_order(p_token text, p_id uuid, p_reason text, p_restock boolean default true)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); pat uuid; mname text; pname text;
begin
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please write the reason.'; end if;
  update public.reservations r set status = 'rejected', reject_reason = trim(p_reason), closed_at = now()
    from public.pharmacies p
   where p.id = r.pharmacy_id and p.owner_id = uid and r.id = p_id and r.status in ('waiting', 'accepted', 'on_the_way')
  returning r.patient_id, (select trade_name from public.medicines where id = r.medicine_id), p.name into pat, mname, pname;
  if pat is null then raise exception 'This order can not be cancelled.'; end if;
  if p_restock then perform public._give_back(p_id); else update public.reservations set held = false where id = p_id; end if;
  perform public._notify(pat, 'Order cancelled', pname || ' cancelled your order of ' || mname || '. Reason: ' || trim(p_reason));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.cancel_order(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.cancel_order(text, uuid, text, boolean) to anon, authenticated;

create or replace function public.cancel_reservation(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin
  update public.reservations set status = 'cancelled', closed_at = now()
   where id = p_id and patient_id = uid and status in ('waiting', 'accepted');
  if not found then raise exception 'This reservation can not be cancelled.'; end if;
  perform public._give_back(p_id);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.expire_old()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; r record;
begin
  for r in update public.reservations set status = 'expired', closed_at = now()
            where id in (select id from public.reservations where status = 'accepted' and fulfil = 'pickup'
                          and accepted_at < now() - interval '2 hours' for update skip locked) returning id, patient_id loop
    perform public._give_back(r.id);
    perform public._notify(r.patient_id, 'Reservation expired', 'You did not pick up your reservation within 2 hours.');
    n := n + 1;
  end loop;
  update public.alerts set active = false where active and expires_at < now();
  return n;
end $$;

drop function public.set_stock(text, bigint, text, integer);
create function public.set_stock(p_token text, p_medicine bigint, p_status text, p_quantity integer, p_strips integer default 0)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid; old text; sent int := 0; spp int;
  packs int := least(greatest(coalesce(p_quantity, 0), 0), 100000); loose int := least(greatest(coalesce(p_strips, 0), 0), 1000);
begin                                                                          -- 13.1, 13.2
  select id into ph from public.pharmacies where owner_id = uid and status = 'approved';
  if ph is null then raise exception 'Your pharmacy is not approved yet.'; end if;
  if p_status is null or p_status not in ('available', 'low', 'out') then raise exception 'Unknown status.'; end if;
  select strips_per_pack into spp from public.medicines where id = p_medicine;
  if spp is null then loose := 0; end if;
  if p_status = 'out' then packs := 0; loose := 0;
  elsif packs = 0 and loose = 0 then raise exception 'Write how many you have, or choose Out of stock.'; end if;
  select status into old from public.stock where pharmacy_id = ph and medicine_id = p_medicine;
  insert into public.stock (pharmacy_id, medicine_id, status, quantity, strips, updated_at) values (ph, p_medicine, p_status, packs, loose, now())
  on conflict (pharmacy_id, medicine_id) do update set status = excluded.status, quantity = excluded.quantity, strips = excluded.strips,
    before_out = null, updated_at = now();
  if p_status = 'available' and coalesce(old, 'out') <> 'available' then sent := public._send_alerts(ph, p_medicine); end if;
  return jsonb_build_object('ok', true, 'alerts_sent', sent);
end $$;
revoke all on function public.set_stock(text, bigint, text, integer, integer) from public, anon, authenticated;
grant execute on function public.set_stock(text, bigint, text, integer, integer) to anon, authenticated;

create or replace function public.upload_stock(p_token text, p_columns text[], p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid; col text; r jsonb; mid bigint; st text; label text; q text; l text;
        updated int := 0; unmatched jsonb := '[]'; bad jsonb := '[]';
begin                                                                          -- 14.1 - 14.3
  select id into ph from public.pharmacies where owner_id = uid and status = 'approved';
  if ph is null then raise exception 'Your pharmacy is not approved yet.'; end if;
  foreach col in array array['trade_name', 'strength', 'status', 'quantity'] loop
    if not col = any (p_columns) then raise exception 'The file is missing the column "%".', col; end if;
  end loop;
  for r in select * from jsonb_array_elements(p_rows) loop
    st := lower(trim(r->>'status')); q := coalesce(trim(r->>'quantity'), ''); l := coalesce(trim(r->>'strips'), '');
    if st = 'out of stock' then st := 'out'; end if;
    label := coalesce(r->>'trade_name', '?') || ' ' || coalesce(r->>'strength', '');
    select id into mid from public.medicines
     where lower(trade_name) = lower(trim(r->>'trade_name')) and lower(strength) = lower(trim(r->>'strength')) limit 1;
    if mid is null then unmatched := unmatched || to_jsonb(label); continue; end if;
    if st is null or st not in ('available', 'low', 'out') or q !~ '^[0-9]{0,6}$' or l !~ '^[0-9]{0,4}$'
       or (st <> 'out' and coalesce(nullif(q, '')::int, 0) = 0 and coalesce(nullif(l, '')::int, 0) = 0) then
      bad := bad || to_jsonb(label); continue;
    end if;
    begin
      perform public.set_stock(p_token, mid, st, nullif(q, '')::int, nullif(l, '')::int);
      updated := updated + 1;
    exception when raise_exception then bad := bad || to_jsonb(label);           -- strips only, of a medicine that has no strips
    end;
  end loop;
  return jsonb_build_object('updated', updated, 'not_matched', jsonb_array_length(unmatched), 'not_matched_rows', unmatched, 'bad_rows', bad);  -- 14.2
end $$;

create or replace function public.stock_list(p_token text, p_query text DEFAULT ''::text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin                                                                          -- 13.3, 15.2, 15.3
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
            'form', m.form, 'status', coalesce(s.status, 'out'), 'quantity', coalesce(s.quantity, 0), 'strips', coalesce(s.strips, 0),
            'strips_per_pack', m.strips_per_pack, 'held_packs', coalesce(h.packs, 0), 'held_strips', coalesce(h.strips, 0), 'updated_at', s.updated_at,
            'outdated', s.updated_at is null or s.updated_at < now() - interval '48 hours') order by m.trade_name)
    from public.medicines m left join public.stock s on s.medicine_id = m.id and s.pharmacy_id = ph
    left join (select medicine_id, sum(packs) filter (where unit <> 'strip') packs, sum(packs) filter (where unit = 'strip') strips
                 from public.reservations where pharmacy_id = ph and held and status in ('accepted', 'on_the_way') group by 1) h on h.medicine_id = m.id
   where p_query = '' or m.trade_name ilike '%' || p_query || '%' or m.active_ingredient ilike '%' || p_query || '%'), '[]');
end $$;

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
             'hours', p.working_hours, 'lat', p.lat, 'lng', p.lng, 'status', s.status, 'updated_at', s.updated_at,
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
            'fulfil', r.fulfil, 'delivery_address', r.delivery_address, 'delivery_fee', r.delivery_fee, 'total', r.items_total + coalesce(r.delivery_fee, 0), 'patient_city', r.ship_to,
            'ship_days', r.ship_days, 'photo', ph2.image, 'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
    left join public.prescription_photos ph2 on ph2.id = r.photo_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted', 'on_the_way')), '[]');
end $$;

revoke all on function public._order_code(uuid), public._give_back(uuid) from public, anon, authenticated;
