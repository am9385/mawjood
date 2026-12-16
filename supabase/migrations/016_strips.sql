-- 016: the patient can reserve strips (شريط) instead of whole packs, for tablets and capsules that come in strips.
-- strips_per_pack is how many strips are in one pack. It starts from the pack size (for example 20 tablets = 2 strips of 10)
-- and the admin can correct it in the catalog. Null means the medicine is only sold as a whole pack.

alter table public.medicines add column if not exists strips_per_pack int check (strips_per_pack is null or strips_per_pack between 2 and 20);
alter table public.reservations add column if not exists unit text not null default 'pack' check (unit in ('pack', 'strip'));

-- first estimate from the pack text: tablets or capsules only, the usual strip sizes in Egypt
update public.medicines m set strips_per_pack = x.strips
  from (select id, (regexp_match(price_pack, '(\d+)'))[1]::int as n from public.medicines
         where form in ('Tablets', 'Capsules') and price_pack ~* '(tab|cap|caplet)') t
  cross join lateral (select case
        when t.n in (20, 30, 40, 50, 60, 100) then t.n / 10
        when t.n = 24 then 2
        when t.n = 28 then 2
        when t.n = 56 then 4
        when t.n = 16 then 2
        else null end as strips) x
 where m.id = t.id and m.strips_per_pack is null and m.category <> 'Women''s health';

drop function if exists public.reserve(text, uuid, bigint, int, text);
create or replace function public.reserve(p_token text, p_pharmacy uuid, p_medicine bigint, p_packs int, p_photo text, p_unit text default 'pack')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); st text; rx boolean; pid uuid; rid uuid; owner uuid; mname text; strips int;
        unit text := coalesce(nullif(p_unit, ''), 'pack');
begin
  -- BookingManager.reserve: check stock through IStockQuery
  select s.status into st from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
   where s.pharmacy_id = p_pharmacy and s.medicine_id = p_medicine and p.status = 'approved';
  if st is null or st = 'out' then raise exception 'This medicine is not available in this pharmacy.'; end if;
  -- PrescriptionManager.check: MedicineRule.checkPacks + PhotoRule.checkPhoto
  if unit not in ('pack', 'strip') then raise exception 'Choose pack or strip.'; end if;
  if p_packs is null or p_packs < 1 or p_packs > 3 then
    raise exception '%', case when unit = 'strip' then 'You can reserve from 1 to 3 strips.' else 'You can reserve from 1 to 3 packs.' end;  -- 9.1
  end if;
  select rx_only, trade_name, strips_per_pack into rx, mname, strips from public.medicines where id = p_medicine;
  if unit = 'strip' and strips is null then raise exception 'This medicine is sold as a whole pack only.'; end if;
  if rx and coalesce(p_photo, '') = '' then raise exception 'This medicine needs a prescription photo.'; end if;      -- 9.2
  if exists (select 1 from public.reservations where patient_id = uid and pharmacy_id = p_pharmacy
             and medicine_id = p_medicine and status in ('waiting', 'accepted')) then
    raise exception 'You already have an open reservation for this medicine in this pharmacy.';
  end if;
  if coalesce(p_photo, '') <> '' then
    insert into public.prescription_photos (image) values (p_photo) returning id into pid;
  end if;
  insert into public.reservations (patient_id, pharmacy_id, medicine_id, packs, unit, photo_id)
  values (uid, p_pharmacy, p_medicine, p_packs, unit, pid) returning id into rid;
  -- ReservationManager.sendToPharmacy (11.1)
  select owner_id into owner from public.pharmacies where id = p_pharmacy;
  perform public._notify(owner, 'New reservation', p_packs || ' ' || unit || case when p_packs > 1 then 's' else '' end || ' of ' || mname
    || ' are waiting for your decision.');
  return jsonb_build_object('id', rid, 'status', 'waiting');
end $$;
revoke all on function public.reserve(text, uuid, bigint, int, text, text) from public;
grant execute on function public.reserve(text, uuid, bigint, int, text, text) to anon, authenticated;

create or replace function public.my_reservations(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 9.3, 10.4
  perform public.expire_old();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'pharmacy', p.name, 'pharmacy_id', p.id, 'address', p.address, 'packs', r.packs, 'unit', r.unit, 'status', r.status,
            'pickup_code', case when r.status = 'accepted' then r.pickup_code end, 'reason', r.reject_reason,
            'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at desc)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.pharmacies p on p.id = r.pharmacy_id
   where r.patient_id = uid), '[]');
end $$;

create or replace function public.pending_requests(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin                                                                          -- 11.1
  perform public.expire_old();
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'rx_only', m.rx_only, 'packs', r.packs, 'unit', r.unit, 'status', r.status, 'patient', u.full_name, 'patient_phone', u.phone,
            'photo', ph2.image, 'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
    left join public.prescription_photos ph2 on ph2.id = r.photo_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted')), '[]');
end $$;

-- the admin sets strips per pack in the catalog
drop function if exists public.save_medicine(text, bigint, text, text, text, text, boolean, text, text, jsonb, numeric, text);
create or replace function public.save_medicine(p_token text, p_id bigint, p_trade text, p_active text, p_strength text, p_form text, p_rx boolean,
                                                p_category text default null, p_name_ar text default null, p_images jsonb default null,
                                                p_price numeric default null, p_price_pack text default null, p_strips int default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare nid bigint;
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
    update public.medicines set trade_name = trim(p_trade), active_ingredient = trim(p_active), strength = trim(p_strength),
           form = p_form, rx_only = p_rx, category = nullif(trim(p_category), ''), name_ar = nullif(trim(p_name_ar), ''),
           images = coalesce(p_images, images),
           price_year = case when p_price is distinct from price and p_price is not null then to_char(now(), 'YYYY-MM-DD') else price_year end,
           price_source = case when p_price is distinct from price and p_price is not null then 'Set by the admin' else price_source end,
           price = coalesce(p_price, price), price_pack = coalesce(nullif(trim(p_price_pack), ''), price_pack),
           strips_per_pack = p_strips
     where id = p_id returning id into nid;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
exception when unique_violation then
  raise exception 'This medicine is already in the catalog.';
end $$;
revoke all on function public.save_medicine(text, bigint, text, text, text, text, boolean, text, text, jsonb, numeric, text, int) from public;
grant execute on function public.save_medicine(text, bigint, text, text, text, text, boolean, text, text, jsonb, numeric, text, int) to anon, authenticated;
