-- 3.2: prescription and license photos leave the database. The files are in a private bucket, this table says who owns each one.
-- Deleted: the photo of an order 30 days after the order closed, a license 90 days after the rejection, a photo that was never used after a day.
-- The edge function "photos" does the work with the files; the browser only gets the number of a photo.
alter table public.prescription_photos rename to photos;
alter table public.photos rename column uploaded_at to created_at;
alter table public.photos alter column image drop not null,                      -- only old photos have it, until they are moved
  add column kind text not null default 'rx' check (kind in ('rx', 'license')),
  add column owner_id uuid references public.users(id) on delete set null,
  add column path text;
update public.photos f set owner_id = r.patient_id from public.reservations r where r.photo_id = f.id;
alter table public.reservations drop constraint reservations_photo_id_fkey,
  add constraint reservations_photo_id_fkey foreign key (photo_id) references public.photos(id) on delete set null;
create index reservations_photo on public.reservations (photo_id) where photo_id is not null;
create index photos_owner on public.photos (owner_id, created_at);

alter table public.pharmacies add column license_id uuid references public.photos(id) on delete set null, add column reviewed_at timestamptz;
do $$
declare p record; f uuid;
begin
  for p in select id, owner_id, license_image from public.pharmacies where coalesce(license_image, '') <> '' loop
    insert into public.photos (kind, owner_id, image) values ('license', p.owner_id, p.license_image) returning id into f;
    update public.pharmacies set license_id = f where id = p.id;
  end loop;
end $$;
update public.pharmacies set reviewed_at = now() where status = 'rejected';       -- the 90 days of the old ones start now
alter table public.pharmacies drop column license_image;

create table public.settings (key text primary key, value jsonb, updated_at timestamptz not null default now());
alter table public.settings enable row level security;
revoke all on public.settings from public, anon, authenticated;

do $$
begin
  if to_regclass('storage.buckets') is not null then                             -- on Supabase; the local copy uses the folder dev/storage
    execute $q$insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('private', 'private', false, 3000000, array['image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing$q$;
  end if;
end $$;

-- a new photo of a logged in user: checks the user, then gives the place of the file
create function public.photo_start(p_token text, p_kind text, p_ext text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; f uuid := gen_random_uuid(); place text;
begin
  if p_kind = 'rx' then uid := public._need(p_token, 'patient');
  elsif p_kind = 'license' then uid := public._need(p_token, 'pharmacist');
  else raise exception 'Unknown action.'; end if;
  if p_ext not in ('jpg', 'png', 'webp') then raise exception 'Choose a clear photo (JPG, PNG or WebP, up to 3 MB).'; end if;
  if (select count(*) from public.photos where owner_id = uid and created_at > now() - interval '1 day') >= 30 then
    raise exception 'You can send up to 30 photos a day.';
  end if;
  place := p_kind || '/' || f || '.' || p_ext;
  insert into public.photos (id, kind, owner_id, path) values (f, p_kind, uid, place);
  return jsonb_build_object('id', f, 'path', place);
end $$;

create function public.photo_view(p_token text, p_id text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token); f public.photos;
begin
  if p_id ~ '^[0-9a-f-]{36}$' then select * into f from public.photos where id = p_id::uuid; end if;
  if f.id is null or not (f.owner_id = u.id or (f.kind = 'license' and u.role = 'admin')
       or (f.kind = 'rx' and exists (select 1 from public.reservations r join public.pharmacies p on p.id = r.pharmacy_id
                                      where r.photo_id = f.id and p.owner_id = u.id))) then
    raise exception 'You can not see this photo, or it was deleted.';
  end if;
  return jsonb_build_object('path', f.path, 'image', f.image);
end $$;

-- the work of the clean-up, at most once in 10 minutes
create function public.photos_due()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare mine int;
begin
  insert into public.settings (key) values ('photos_tidy')
  on conflict (key) do update set updated_at = now() where settings.updated_at < now() - interval '10 minutes';
  get diagnostics mine = row_count;
  if mine = 0 then return null; end if;
  return jsonb_build_object(
    'remove', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'path', x.path)), '[]') from (
       select f.id, f.path from public.photos f
        where f.created_at < now() - interval '1 day'
          and not exists (select 1 from public.reservations r where r.photo_id = f.id
                           and (r.closed_at is null or r.closed_at > now() - interval '30 days'))
          and not exists (select 1 from public.pharmacies p where p.license_id = f.id
                           and (p.status <> 'rejected' or p.reviewed_at is null or p.reviewed_at > now() - interval '90 days'))
        limit 100) x),
    'move', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'image', x.image)), '[]') from (
       select id, kind, image from public.photos where image ~ '^data:image/(jpeg|png|webp);base64,' and path is null limit 10) x));   -- the drawings of the demo pharmacies stay
end $$;

create function public.photo_moved(p_id uuid, p_path text) returns void
language sql security definer set search_path = public as $$ update public.photos set path = p_path, image = null where id = p_id $$;
create function public.photos_removed(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$ delete from public.photos where id = any (p_ids) $$;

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
  if p_photo ~ '^[0-9a-f-]{36}$' then select id into pid from public.photos where id = p_photo::uuid and owner_id = uid and kind = 'rx'; end if;
  if m.rx_only and pid is null then raise exception 'This medicine needs a prescription photo.'; end if;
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

create or replace function public.pending_requests(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin
  perform public.expire_old();
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'rx_only', m.rx_only, 'packs', r.packs, 'unit', r.unit, 'status', r.status, 'patient', u.full_name, 'patient_phone', u.phone,
            'fulfil', r.fulfil, 'delivery_address', r.delivery_address, 'delivery_fee', r.delivery_fee, 'total', r.items_total + coalesce(r.delivery_fee, 0), 'patient_city', r.ship_to,
            'ship_days', r.ship_days, 'photo_id', r.photo_id,
            'hours_left', case when r.status = 'accepted' and r.fulfil <> 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + case when r.fulfil = 'shipping' then interval '48 hours' else interval '24 hours' end - now()) / 3600)) end,
            'late', r.status = 'on_the_way' and coalesce(r.out_at, r.accepted_at) < now() - make_interval(days => public._late_days(r.fulfil, r.ship_days)), 'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.pickup_by - now()) / 60)) end, 'pickup_by', r.pickup_by)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted', 'on_the_way')), '[]');
end $$;

create or replace function public.my_pharmacy(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); r jsonb;
begin
  select to_jsonb(p) - 'license_id' || jsonb_build_object('has_license', p.license_id is not null) into r from public.pharmacies p where owner_id = uid;
  return r;
end $$;

create or replace function public.pending_pharmacies(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'area', p.area,
            'phone', p.phone, 'hours', p.working_hours, 'last_reason', p.reject_reason, 'owner', u.full_name, 'owner_phone', u.phone,
            'lat', p.lat, 'lng', p.lng, 'license_id', p.license_id, 'created_at', p.created_at) order by p.created_at)
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.status = 'pending' and (u.phone_verified or u.email_verified)), '[]');
end $$;

create or replace function public.verify_pharmacy(p_token text, p_id uuid, p_approve boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare ph text; owner uuid; pname text; n int;
begin
  perform public._need(p_token, 'admin');
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Please write the reason of the rejection.'; end if;
  update public.pharmacies set status = case when p_approve then 'approved' else 'rejected' end,       -- 5.1, 5.2
         reviewed_at = now(), reject_reason = case when p_approve then null else p_reason end
   where id = p_id and status = 'pending'
  returning owner_id, name into owner, pname;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'This registration is not pending any more.'; end if;
  select phone into ph from public.users where id = owner;
  if p_approve then
    perform public._sms(ph, 'Mawjood: your pharmacy ' || pname || ' was approved. Log in with your mobile number to update your stock.');
    perform public._notify(owner, 'Pharmacy approved', pname || ' was approved. Patients can find it now. Update your stock to receive orders.');
  else
    perform public._sms(ph, 'Mawjood: your pharmacy registration was rejected. Reason: ' || p_reason);   -- 5.3
    perform public._notify(owner, 'Registration rejected', 'Reason: ' || p_reason);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- p_license is now the place of the file: the edge function "account" saves the photo first
create or replace function public.register_pharmacy(p_owner_name text, p_phone text, p_password text, p_name text, p_address text, p_pharmacy_phone text, p_area text, p_lat double precision, p_lng double precision, p_license text, p_email text, p_opens text, p_closes text, p_closed_days integer[])
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; lic uuid; mail text := public._email(p_email);
begin                                                                          -- 4.1 - 4.3
  if coalesce(trim(p_owner_name), '') = '' then raise exception 'Write your name.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_address), '') = '' then raise exception 'Write the name of the pharmacy and its address.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  if coalesce(p_phone, '') !~ '^01[0-9]{9}$' then raise exception 'The phone number must be 11 digits and start with 01.'; end if;
  perform public._check_hours(p_opens, p_closes, p_closed_days);
  if p_lat is null or p_lng is null then raise exception 'Please pin the pharmacy location on the map.'; end if;
  if coalesce(p_license, '') !~ '^license/[0-9a-f-]{36}\.(jpg|png|webp)$' then
    raise exception 'Please upload a copy of the pharmacy license.';
  end if;
  perform public._free_phone(p_phone);
  insert into public.users (full_name, phone, area, role, pass_hash, email)
  values (trim(p_owner_name), p_phone, p_area, 'pharmacist', crypt(p_password, gen_salt('bf')), mail) returning id into uid;
  insert into public.photos (kind, owner_id, path) values ('license', uid, p_license) returning id into lic;
  insert into public.pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, license_id, opens, closes, closed_days)
  values (uid, trim(p_name), trim(p_address), p_pharmacy_phone, public._hours_text(p_opens::time, p_closes::time, coalesce(p_closed_days, '{}')), p_area, p_lat, p_lng, lic,
          p_opens::time, p_closes::time, coalesce(p_closed_days, '{}'));
  return public._new_code(p_phone, 'verify', mail);
end $$;

create or replace function public.resubmit_pharmacy(p_token text, p_name text, p_address text, p_pharmacy_phone text, p_area text, p_lat double precision, p_lng double precision, p_opens text, p_closes text, p_closed_days integer[], p_license text DEFAULT NULL::text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph public.pharmacies; lic uuid;
begin
  select * into ph from public.pharmacies where owner_id = uid for update;
  if ph.id is null or ph.status <> 'rejected' then raise exception 'This registration is not rejected, so it can not be sent again.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_address), '') = '' then raise exception 'Write the name of the pharmacy and its address.'; end if;
  perform public._check_hours(p_opens, p_closes, p_closed_days);
  if p_lat is null or p_lng is null then raise exception 'Please pin the pharmacy location on the map.'; end if;
  if coalesce(p_license, '') = '' then lic := ph.license_id;                      -- the photo that was sent before
  elsif p_license ~ '^[0-9a-f-]{36}$' then select id into lic from public.photos where id = p_license::uuid and owner_id = uid and kind = 'license'; end if;
  if lic is null then
    raise exception 'Please upload a copy of the pharmacy license.';
  end if;
  update public.pharmacies set status = 'pending', name = trim(p_name), address = trim(p_address), phone = p_pharmacy_phone, area = p_area, lat = p_lat, lng = p_lng,
         opens = p_opens::time, closes = p_closes::time, closed_days = coalesce(p_closed_days, '{}'),
         working_hours = public._hours_text(p_opens::time, p_closes::time, coalesce(p_closed_days, '{}')),
         license_id = lic, created_at = now()      -- the reason stays, so the admin sees why it was rejected
   where id = ph.id;
  update public.users set area = p_area where id = uid;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.photo_start(text, text, text), public.photo_view(text, text), public.photos_due(), public.photo_moved(uuid, text), public.photos_removed(uuid[]) from public, anon, authenticated;
grant execute on function public.photo_start(text, text, text), public.photo_view(text, text), public.photos_due(), public.photo_moved(uuid, text), public.photos_removed(uuid[]) to service_role;

-- the clean-up runs every hour, also when nobody sends a photo (only on Supabase: the local copy has no pg_net)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    perform cron.schedule('mawjood-photos-tidy', '23 * * * *', $q$select net.http_post(
      url := 'https://kbwukivhvnqwiosixrzg.supabase.co/functions/v1/photos', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{"action": "tidy"}'::jsonb)$q$);
  end if;
end $$;
