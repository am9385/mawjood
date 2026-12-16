-- 023: delivery fee by distance, and demo pharmacy addresses that match their map pins
-- (each demo address is the real street at the pin, so Google Maps shows the same street)

create or replace function public._delivery_fee(p_km double precision)
returns numeric language sql immutable set search_path = public as $$
  select greatest(15, ceil((10 + 3 * coalesce(p_km, 3)) / 5) * 5)::numeric
$$;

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
    -- the fee grows with the distance (same rule as the app shows): 10 EGP + 3 EGP a km, rounded up to 5, at least 15
    fee := public._delivery_fee(case when p_lat is null then null else public._km(p_lat, p_lng, ph.lat, ph.lng) end);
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

update public.pharmacies set address = 'Gabr Mosque St, Moharam Bek, Alexandria' where id::text like '001c72a1%';
update public.pharmacies set address = 'Aitab St, Mandara, Alexandria' where id::text like '0749ca67%';
update public.pharmacies set address = 'Malek Hanafy St, Mandara, Alexandria' where id::text like '1193f9db%';
update public.pharmacies set address = 'Fatma El Youssef St, Cleopatra, Alexandria' where id::text like '17714d62%';
update public.pharmacies set address = 'Medan Orabi St, Mansheya, Alexandria' where id::text like '25f4a8d3%';
update public.pharmacies set address = 'El Geish Rd (Corniche), Stanley, Alexandria' where id::text like '3a3f2b43%';
update public.pharmacies set address = 'Albert El Awal St, Smouha, Alexandria' where id::text like '52329fdd%';
update public.pharmacies set address = 'El Masanei Rd, Dekheila, Alexandria' where id::text like '669145fb%';
update public.pharmacies set address = 'Abou Arab St, Miami, Alexandria' where id::text like '67ee013a%';
update public.pharmacies set address = 'Port Said St, Abu Qir, Alexandria', lat = 31.316, lng = 30.061 where id::text like '723a2b01%';
update public.pharmacies set address = 'Ismail Zaki Ahmed St, Kafr Abdo, Alexandria' where id::text like '881da4bc%';
update public.pharmacies set address = 'Street 4, Hanoville, Agami, Alexandria' where id::text like '96ceb547%';
update public.pharmacies set address = 'Sherket El Kahraba 1 St, Agami, Alexandria' where id::text like '980812f7%';
update public.pharmacies set address = 'El Ghorfa El Togareya St, Raml Station, Alexandria', lat = 31.201, lng = 29.8995 where id::text like '98ac08d2%';
update public.pharmacies set address = 'Street 283, Louran, Alexandria' where id::text like 'bdc262cb%';
update public.pharmacies set address = 'Mansour Fahmy St, Ibrahimia, Alexandria' where id::text like 'cb38785e%';
update public.pharmacies set address = 'Denshway St, Sidi Gaber, Alexandria', lat = 31.2205, lng = 29.944 where id::text like 'd5b9060b%';
update public.pharmacies set address = 'Abdel Fattah El Tawil St, Roushdy, Alexandria' where id::text like 'dca2cfc1%';
update public.pharmacies set address = 'Gamal Abdel Nasser St, Gleem, Alexandria', lat = 31.2385, lng = 29.9632 where id::text like 'e3c62702%';
update public.pharmacies set address = 'Sidi El Hegazy St, Bahary, Alexandria' where id::text like 'ece8fcef%';
update public.pharmacies set address = 'Ibrahim El Sayed St, Sidi Bishr, Alexandria' where id::text like 'f4957397%';
