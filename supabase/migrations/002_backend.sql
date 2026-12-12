-- Mawjood backend: business logic as Postgres functions, called from the website with supabase.rpc().
-- Each function checks the session token and the role first. The numbers in the comments are the
-- low-level functional requirements of the PM1 report.

-- =====================================================================================  helpers
create or replace function public._me(p_token text) returns public.users
language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin
  select us.* into u from public.sessions s join public.users us on us.id = s.user_id
   where s.token = p_token and s.expires_at > now();
  if not found then raise exception 'Please log in again.'; end if;
  return u;
end $$;

create or replace function public._need(p_token text, p_role text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin
  u := public._me(p_token);
  if u.role <> p_role then raise exception 'This page is only for the % role.', p_role; end if;  -- 2.2
  return u.id;
end $$;

create or replace function public._km(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable as $$
  select 6371 * 2 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
         + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public._sms(p_phone text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into public.sms_outbox (phone, body) values (p_phone, p_body);
$$;

create or replace function public._notify(p_user uuid, p_title text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, title, body) values (p_user, p_title, p_body);
$$;

create or replace function public._new_code(p_phone text, p_purpose text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text := lpad((floor(random() * 1000000))::int::text, 6, '0');
begin
  update public.sms_codes set used = true where phone = p_phone and purpose = p_purpose and not used;
  insert into public.sms_codes (phone, code, purpose) values (p_phone, c, p_purpose);
  return c;
end $$;

create or replace function public._check_code(p_phone text, p_code text, p_purpose text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.sms_codes;
begin
  select * into r from public.sms_codes
   where phone = p_phone and purpose = p_purpose and not used order by created_at desc limit 1;
  if not found or r.code <> p_code then raise exception 'The code is not correct.'; end if;
  if r.created_at < now() - interval '5 minutes' then                         -- 1.2, 2.7
    raise exception 'The code is older than 5 minutes. Ask for a new code.';
  end if;
  update public.sms_codes set used = true where id = r.id;
end $$;

create or replace function public._new_session(p_user uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare t text := encode(gen_random_bytes(24), 'hex');
begin
  insert into public.sessions (token, user_id) values (t, p_user);
  return t;
end $$;

-- =====================================================================================  1, 2  accounts and login
create or replace function public.register_patient(p_name text, p_phone text, p_area text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin                                                                          -- 1.1
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  if exists (select 1 from public.users where phone = p_phone) then raise exception 'This phone number already has an account.'; end if;
  insert into public.users (full_name, phone, area, role, pass_hash)
  values (trim(p_name), p_phone, p_area, 'patient', crypt(p_password, gen_salt('bf')));
  c := public._new_code(p_phone, 'verify');                                      -- 1.2
  perform public._sms(p_phone, 'Mawjood: your verification code is ' || c || '. It expires in 5 minutes.');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.verify_phone(p_phone text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin
  perform public._check_code(p_phone, p_code, 'verify');
  update public.users set phone_verified = true where phone = p_phone returning * into u;
  return jsonb_build_object('token', public._new_session(u.id), 'role', u.role, 'name', u.full_name);
end $$;

create or replace function public.resend_code(p_phone text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare last timestamptz; c text;
begin                                                                          -- 1.3
  select max(created_at) into last from public.sms_codes where phone = p_phone and purpose = 'verify';
  if last is not null and last > now() - interval '60 seconds' then
    raise exception 'Please wait % seconds before asking for a new code.', 60 - extract(epoch from now() - last)::int;
  end if;
  if not exists (select 1 from public.users where phone = p_phone and not phone_verified) then
    raise exception 'There is no unverified account with this phone number.';
  end if;
  c := public._new_code(p_phone, 'verify');
  perform public._sms(p_phone, 'Mawjood: your verification code is ' || c || '. It expires in 5 minutes.');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.login(p_phone text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin                                                                          -- 2.1
  select * into u from public.users where phone = p_phone;
  if not found then raise exception 'Wrong phone number or password.'; end if;
  if u.locked_until is not null and u.locked_until > now() then                 -- 2.4
    raise exception 'This account is locked for % more minutes after 5 wrong attempts.',
      ceil(extract(epoch from u.locked_until - now()) / 60);
  end if;
  if u.pass_hash <> crypt(p_password, u.pass_hash) then
    if u.failed_logins + 1 >= 5 then
      update public.users set failed_logins = 0, locked_until = now() + interval '15 minutes' where id = u.id;
      return jsonb_build_object('error', 'Wrong password 5 times. The account is locked for 15 minutes.');
    end if;
    update public.users set failed_logins = failed_logins + 1 where id = u.id;
    return jsonb_build_object('error', 'Wrong phone number or password.');
  end if;
  if u.role = 'patient' and not u.phone_verified then
    return jsonb_build_object('error', 'Please verify your phone number first.', 'verify', true);
  end if;
  update public.users set failed_logins = 0, locked_until = null where id = u.id;
  return jsonb_build_object('token', public._new_session(u.id), 'role', u.role, 'name', u.full_name);
end $$;

create or replace function public.logout(p_token text)
returns jsonb language sql security definer set search_path = public as $$       -- 2.3
  delete from public.sessions where token = p_token;
  select jsonb_build_object('ok', true);
$$;

create or replace function public.me(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin
  u := public._me(p_token);
  return jsonb_build_object('id', u.id, 'name', u.full_name, 'phone', u.phone, 'area', u.area, 'role', u.role);
end $$;

create or replace function public.request_reset(p_phone text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin                                                                          -- 2.5
  if exists (select 1 from public.users where phone = p_phone) then
    c := public._new_code(p_phone, 'reset');
    perform public._sms(p_phone, 'Mawjood: your password reset code is ' || c || '. It expires in 5 minutes.');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.reset_password(p_phone text, p_code text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin                                                                          -- 2.6, 2.7
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  perform public._check_code(p_phone, p_code, 'reset');
  update public.users set pass_hash = crypt(p_password, gen_salt('bf')), failed_logins = 0, locked_until = null
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end $$;

-- demo only: the SMS Gateway is simulated, so the app shows the last messages sent to a phone
create or replace function public.demo_sms_inbox(p_phone text)
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('body', body, 'at', created_at) order by created_at desc), '[]')
    from (select * from public.sms_outbox where phone = p_phone order by created_at desc limit 5) x;
$$;

-- =====================================================================================  4, 5  pharmacy registration
create or replace function public.register_pharmacy(p_owner_name text, p_phone text, p_password text,
  p_name text, p_address text, p_pharmacy_phone text, p_hours text, p_area text, p_lat float8, p_lng float8,
  p_license text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid;
begin                                                                          -- 4.1 - 4.3
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  if exists (select 1 from public.users where phone = p_phone) then raise exception 'This phone number already has an account.'; end if;
  if p_lat is null or p_lng is null then raise exception 'Please pin the pharmacy location on the map.'; end if;
  if coalesce(p_license, '') = '' then raise exception 'Please upload a copy of the pharmacy license.'; end if;
  insert into public.users (full_name, phone, area, role, pass_hash, phone_verified)
  values (trim(p_owner_name), p_phone, p_area, 'pharmacist', crypt(p_password, gen_salt('bf')), true)
  returning id into uid;
  insert into public.pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, license_image)
  values (uid, trim(p_name), p_address, p_pharmacy_phone, p_hours, p_area, p_lat, p_lng, p_license);
  return jsonb_build_object('ok', true, 'status', 'pending');
end $$;

create or replace function public.my_pharmacy(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); r jsonb;
begin
  select to_jsonb(p) - 'license_image' into r from public.pharmacies p where owner_id = uid;
  return r;
end $$;

create or replace function public.pending_pharmacies(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'area', p.area,
            'phone', p.phone, 'hours', p.working_hours, 'owner', u.full_name, 'owner_phone', u.phone,
            'lat', p.lat, 'lng', p.lng, 'license', p.license_image, 'created_at', p.created_at) order by p.created_at)
    from public.pharmacies p join public.users u on u.id = p.owner_id where p.status = 'pending'), '[]');
end $$;

create or replace function public.verify_pharmacy(p_token text, p_id uuid, p_approve boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare ph text;
begin
  perform public._need(p_token, 'admin');
  if p_approve then                                                            -- 5.1
    update public.pharmacies set status = 'approved', reject_reason = null where id = p_id and status = 'pending';
  else                                                                         -- 5.2
    if coalesce(trim(p_reason), '') = '' then raise exception 'Please write the reason of the rejection.'; end if;
    update public.pharmacies set status = 'rejected', reject_reason = p_reason where id = p_id and status = 'pending';
    select u.phone into ph from public.pharmacies p join public.users u on u.id = p.owner_id where p.id = p_id;
    perform public._sms(ph, 'Mawjood: your pharmacy registration was rejected. Reason: ' || p_reason);   -- 5.3
  end if;
  if not found then raise exception 'This registration is not pending any more.'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- =====================================================================================  6, 7, 8, 15  search
create or replace function public.list_medicines(p_query text default '')
returns jsonb language sql security definer set search_path = public as $$       -- 18.3 and search box
  select coalesce(jsonb_agg(to_jsonb(m) order by m.trade_name), '[]') from public.medicines m
   where p_query = '' or m.trade_name ilike '%' || p_query || '%' or m.active_ingredient ilike '%' || p_query || '%';
$$;

create or replace function public.search_medicine(p_token text, p_query text, p_lat float8, p_lng float8, p_radius_km float8 default 5)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); med public.medicines; results jsonb; alts jsonb; ar text;
begin
  if coalesce(trim(p_query), '') = '' then raise exception 'Please write the medicine name.'; end if;
  -- 6.1: trade name (English or Arabic, name_ar) or active ingredient
  select * into med from public.medicines
   where trade_name ilike trim(p_query) || '%' or active_ingredient ilike trim(p_query) || '%' or trade_name ilike '%' || trim(p_query) || '%'
      or name_ar like '%' || trim(p_query) || '%'
   order by (trade_name ilike trim(p_query) || '%') desc, trade_name limit 1;
  select area into ar from public.users where id = uid;
  if not found or med.id is null then
    insert into public.searches (patient_id, query, area, lat, lng, found) values (uid, p_query, ar, p_lat, p_lng, false);
    return jsonb_build_object('medicine', null, 'results', '[]'::jsonb, 'alternatives', '[]'::jsonb);
  end if;
  -- 6.2, 7.1, 15.1
  select coalesce(jsonb_agg(x order by (x->>'distance_km')::numeric), '[]') into results from (
    select jsonb_build_object('pharmacy_id', p.id, 'name', p.name, 'address', p.address, 'phone', p.phone,
             'hours', p.working_hours, 'lat', p.lat, 'lng', p.lng, 'status', s.status, 'updated_at', s.updated_at,
             'distance_km', round(public._km(p_lat, p_lng, p.lat, p.lng)::numeric, 2),
             'outdated', (select max(updated_at) from public.stock where pharmacy_id = p.id) < now() - interval '48 hours') x
      from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
     where s.medicine_id = med.id and s.status in ('available', 'low') and p.status = 'approved'
       and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km) q;
  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)          -- 6.3
  values (uid, med.id, p_query, ar, p_lat, p_lng, jsonb_array_length(results) > 0);
  alts := '[]';
  if jsonb_array_length(results) = 0 then                                     -- 8.1, 8.2
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
             'form', m.form, 'pharmacies_nearby', (select count(*) from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
               where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                 and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km))), '[]')
      into alts from public.medicines m
     where m.active_ingredient = med.active_ingredient and m.strength = med.strength and m.id <> med.id;
  end if;
  return jsonb_build_object('medicine', to_jsonb(med), 'results', results, 'alternatives', alts);
end $$;

create or replace function public.recent_searches(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 6.4
  return coalesce((select jsonb_agg(query order by last desc) from (
    select query, max(created_at) as last from public.searches where patient_id = uid
     group by query order by max(created_at) desc limit 5) x), '[]');
end $$;

-- =====================================================================================  9, 10, 11, 12  reservations
create or replace function public.expire_old()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare n int; r record;
begin                                                                          -- 12.2 (ExpiryManager)
  n := 0;
  for r in update public.reservations set status = 'expired', closed_at = now()
            where status = 'accepted' and accepted_at < now() - interval '2 hours' returning patient_id loop
    perform public._notify(r.patient_id, 'Reservation expired', 'You did not pick up your reservation within 2 hours.');
    n := n + 1;
  end loop;
  update public.alerts set active = false where active and expires_at < now();  -- 17.5
  return n;
end $$;

create or replace function public.reserve(p_token text, p_pharmacy uuid, p_medicine bigint, p_packs int, p_photo text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); st text; rx boolean; pid uuid; rid uuid; owner uuid; mname text;
begin
  -- BookingManager.reserve: check stock through IStockQuery
  select s.status into st from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
   where s.pharmacy_id = p_pharmacy and s.medicine_id = p_medicine and p.status = 'approved';
  if st is null or st = 'out' then raise exception 'This medicine is not available in this pharmacy.'; end if;
  -- PrescriptionManager.check: MedicineRule.checkPacks + PhotoRule.checkPhoto
  if p_packs is null or p_packs < 1 or p_packs > 3 then raise exception 'You can reserve from 1 to 3 packs.'; end if;  -- 9.1
  select rx_only, trade_name into rx, mname from public.medicines where id = p_medicine;
  if rx and coalesce(p_photo, '') = '' then raise exception 'This medicine needs a prescription photo.'; end if;      -- 9.2
  if exists (select 1 from public.reservations where patient_id = uid and pharmacy_id = p_pharmacy
             and medicine_id = p_medicine and status in ('waiting', 'accepted')) then
    raise exception 'You already have an open reservation for this medicine in this pharmacy.';
  end if;
  if coalesce(p_photo, '') <> '' then
    insert into public.prescription_photos (image) values (p_photo) returning id into pid;
  end if;
  insert into public.reservations (patient_id, pharmacy_id, medicine_id, packs, photo_id)
  values (uid, p_pharmacy, p_medicine, p_packs, pid) returning id into rid;
  -- ReservationManager.sendToPharmacy (11.1)
  select owner_id into owner from public.pharmacies where id = p_pharmacy;
  perform public._notify(owner, 'New reservation', p_packs || ' pack(s) of ' || mname || ' are waiting for your decision.');
  return jsonb_build_object('id', rid, 'status', 'waiting');
end $$;

create or replace function public.my_reservations(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 9.3, 10.4
  perform public.expire_old();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'pharmacy', p.name, 'pharmacy_id', p.id, 'address', p.address, 'packs', r.packs, 'status', r.status,
            'pickup_code', case when r.status = 'accepted' then r.pickup_code end, 'reason', r.reject_reason,
            'created_at', r.created_at,
            'minutes_left', case when r.status = 'accepted'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at desc)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.pharmacies p on p.id = r.pharmacy_id
   where r.patient_id = uid), '[]');
end $$;

create or replace function public.cancel_reservation(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 10.3
  update public.reservations set status = 'cancelled', closed_at = now()
   where id = p_id and patient_id = uid and status in ('waiting', 'accepted');
  if not found then raise exception 'This reservation can not be cancelled.'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.pending_requests(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin                                                                          -- 11.1
  perform public.expire_old();
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'rx_only', m.rx_only, 'packs', r.packs, 'status', r.status, 'patient', u.full_name, 'patient_phone', u.phone,
            'photo', ph2.image, 'created_at', r.created_at,
            'minutes_left', case when r.status = 'accepted'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
    left join public.prescription_photos ph2 on ph2.id = r.photo_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted')), '[]');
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
    code := lpad((floor(random() * 10000))::int::text, 4, '0');                -- 10.2 makePickupCode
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

create or replace function public.confirm_pickup(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); rid uuid; pat uuid;
begin                                                                          -- 12.1
  perform public.expire_old();
  update public.reservations r set status = 'picked_up', closed_at = now()
    from public.pharmacies p
   where p.id = r.pharmacy_id and p.owner_id = uid and r.status = 'accepted' and r.pickup_code = trim(p_code)
  returning r.id, r.patient_id into rid, pat;
  if rid is null then raise exception 'No accepted reservation has this pickup code.'; end if;
  perform public._notify(pat, 'Picked up', 'Thank you. Your reservation was picked up.');
  return jsonb_build_object('ok', true, 'id', rid);
end $$;

-- =====================================================================================  13, 14, 15, 17  stock and alerts
create or replace function public._send_alerts(p_pharmacy uuid, p_medicine bigint) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare a record; n int := 0; p public.pharmacies; mname text;
begin                                                                          -- 17.2
  select * into p from public.pharmacies where id = p_pharmacy and status = 'approved';
  if not found then return 0; end if;
  select trade_name into mname from public.medicines where id = p_medicine;
  for a in select * from public.alerts where medicine_id = p_medicine and active and expires_at > now()
             and public._km(lat, lng, p.lat, p.lng) <= radius_km loop
    perform public._notify(a.patient_id, mname || ' is available', mname || ' is now available at ' || p.name || ', ' || p.address
      || ' (' || round(public._km(a.lat, a.lng, p.lat, p.lng)::numeric, 1) || ' km from you).');
    update public.alerts set active = false, sent_at = now() where id = a.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.stock_list(p_token text, p_query text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin                                                                          -- 13.3, 15.2, 15.3
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
            'form', m.form, 'status', coalesce(s.status, 'out'), 'quantity', coalesce(s.quantity, 0), 'updated_at', s.updated_at,
            'outdated', s.updated_at is null or s.updated_at < now() - interval '48 hours') order by m.trade_name)
    from public.medicines m left join public.stock s on s.medicine_id = m.id and s.pharmacy_id = ph
   where p_query = '' or m.trade_name ilike '%' || p_query || '%' or m.active_ingredient ilike '%' || p_query || '%'), '[]');
end $$;

create or replace function public.set_stock(p_token text, p_medicine bigint, p_status text, p_quantity int)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid; old text; sent int := 0;
begin                                                                          -- 13.1, 13.2
  select id into ph from public.pharmacies where owner_id = uid and status = 'approved';
  if ph is null then raise exception 'Your pharmacy is not approved yet.'; end if;
  if p_status not in ('available', 'low', 'out') then raise exception 'Unknown status.'; end if;
  select status into old from public.stock where pharmacy_id = ph and medicine_id = p_medicine;
  insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
  values (ph, p_medicine, p_status, greatest(coalesce(p_quantity, 0), 0), now())
  on conflict (pharmacy_id, medicine_id) do update set status = excluded.status, quantity = excluded.quantity, updated_at = now();
  if p_status = 'available' and coalesce(old, 'out') <> 'available' then
    sent := public._send_alerts(ph, p_medicine);
  end if;
  return jsonb_build_object('ok', true, 'alerts_sent', sent);
end $$;

create or replace function public.upload_stock(p_token text, p_columns text[], p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid; col text; r jsonb; mid bigint; st text;
        updated int := 0; unmatched jsonb := '[]'; old text;
begin                                                                          -- 14.1 - 14.3
  select id into ph from public.pharmacies where owner_id = uid and status = 'approved';
  if ph is null then raise exception 'Your pharmacy is not approved yet.'; end if;
  foreach col in array array['trade_name', 'strength', 'status', 'quantity'] loop
    if not col = any (p_columns) then raise exception 'The file is missing the column "%".', col; end if;
  end loop;
  for r in select * from jsonb_array_elements(p_rows) loop
    st := lower(trim(r->>'status'));
    if st = 'out of stock' then st := 'out'; end if;
    select id into mid from public.medicines
     where lower(trade_name) = lower(trim(r->>'trade_name')) and lower(strength) = lower(trim(r->>'strength')) limit 1;
    if mid is null or st not in ('available', 'low', 'out') then
      unmatched := unmatched || jsonb_build_array(coalesce(r->>'trade_name', '?') || ' ' || coalesce(r->>'strength', ''));
      continue;
    end if;
    select status into old from public.stock where pharmacy_id = ph and medicine_id = mid;
    insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
    values (ph, mid, st, greatest(coalesce((r->>'quantity')::int, 0), 0), now())
    on conflict (pharmacy_id, medicine_id) do update set status = excluded.status, quantity = excluded.quantity, updated_at = now();
    if st = 'available' and coalesce(old, 'out') <> 'available' then perform public._send_alerts(ph, mid); end if;
    updated := updated + 1;
  end loop;
  return jsonb_build_object('updated', updated, 'not_matched', jsonb_array_length(unmatched), 'not_matched_rows', unmatched);  -- 14.2
end $$;

create or replace function public.create_alert(p_token text, p_medicine bigint, p_lat float8, p_lng float8, p_radius_km float8)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 17.1
  if exists (select 1 from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
              where s.medicine_id = p_medicine and s.status in ('available', 'low') and p.status = 'approved'
                and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km) then
    raise exception 'This medicine is already available near you.';
  end if;
  if exists (select 1 from public.alerts where patient_id = uid and medicine_id = p_medicine and active) then
    raise exception 'You already have an alert for this medicine.';
  end if;
  insert into public.alerts (patient_id, medicine_id, lat, lng, radius_km) values (uid, p_medicine, p_lat, p_lng, p_radius_km);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_alerts(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 17.3
  perform public.expire_old();
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'medicine', m.trade_name || ' ' || m.strength,
            'radius_km', a.radius_km, 'active', a.active, 'created_at', a.created_at, 'expires_at', a.expires_at, 'sent_at', a.sent_at)
            order by a.created_at desc)
    from public.alerts a join public.medicines m on m.id = a.medicine_id where a.patient_id = uid), '[]');
end $$;

create or replace function public.cancel_alert(p_token text, p_id bigint)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 17.4
  update public.alerts set active = false where id = p_id and patient_id = uid and active;
  if not found then raise exception 'This alert is not active.'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_notifications(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token); res jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'is_read', is_read, 'at', created_at)
            order by created_at desc), '[]') into res
    from (select * from public.notifications where user_id = u.id order by created_at desc limit 30) x;
  update public.notifications set is_read = true where user_id = u.id and not is_read;
  return res;
end $$;

-- =====================================================================================  16  local demand
create or replace function public.local_demand(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); p public.pharmacies;
begin                                                                          -- 16.1, 16.2
  select * into p from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(x order by (x->>'searches')::int desc) from (
    select jsonb_build_object('medicine', coalesce(m.trade_name || ' ' || m.strength, s.query), 'searches', count(*)) x
      from public.searches s left join public.medicines m on m.id = s.medicine_id
     where not s.found and s.created_at > now() - interval '7 days' and s.lat is not null
       and public._km(p.lat, p.lng, s.lat, s.lng) <= 3
     group by coalesce(m.trade_name || ' ' || m.strength, s.query)
     order by count(*) desc limit 10) q), '[]');
end $$;

-- =====================================================================================  18  catalog
create or replace function public.save_medicine(p_token text, p_id bigint, p_trade text, p_active text, p_strength text, p_form text, p_rx boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare nid bigint;
begin                                                                          -- 18.1, 18.2
  perform public._need(p_token, 'admin');
  if coalesce(trim(p_trade), '') = '' or coalesce(trim(p_active), '') = '' or coalesce(trim(p_strength), '') = '' then
    raise exception 'Trade name, active ingredient and strength are required.';
  end if;
  if p_id is null then
    insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only)
    values (trim(p_trade), trim(p_active), trim(p_strength), coalesce(p_form, 'Tablets'), coalesce(p_rx, false)) returning id into nid;
  else
    update public.medicines set trade_name = trim(p_trade), active_ingredient = trim(p_active), strength = trim(p_strength),
           form = p_form, rx_only = p_rx where id = p_id returning id into nid;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
exception when unique_violation then
  raise exception 'This medicine is already in the catalog.';
end $$;

-- =====================================================================================  19  wrong-stock reports
create or replace function public.report_wrong_stock(p_token text, p_pharmacy uuid, p_medicine bigint, p_note text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 19.1
  insert into public.wrong_stock_reports (patient_id, pharmacy_id, medicine_id, note) values (uid, p_pharmacy, p_medicine, p_note);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.open_reports(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'pharmacy', p.name, 'pharmacy_status', p.status,
            'medicine', m.trade_name || ' ' || m.strength, 'note', r.note, 'patient', u.full_name, 'created_at', r.created_at,
            'confirmed_30d', (select count(*) from public.wrong_stock_reports c where c.pharmacy_id = p.id
                              and c.status = 'confirmed' and c.reviewed_at > now() - interval '30 days')) order by r.created_at)
    from public.wrong_stock_reports r join public.pharmacies p on p.id = r.pharmacy_id join public.users u on u.id = r.patient_id
    left join public.medicines m on m.id = r.medicine_id where r.status = 'open'), '[]');
end $$;

create or replace function public.review_report(p_token text, p_id bigint, p_confirm boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare ph uuid; n int; hidden boolean := false;
begin                                                                          -- 19.2, 19.3
  perform public._need(p_token, 'admin');
  update public.wrong_stock_reports set status = case when p_confirm then 'confirmed' else 'dismissed' end, reviewed_at = now()
   where id = p_id and status = 'open' returning pharmacy_id into ph;
  if ph is null then raise exception 'This report is not open any more.'; end if;
  if p_confirm then                                                            -- 19.4
    select count(*) into n from public.wrong_stock_reports
     where pharmacy_id = ph and status = 'confirmed' and reviewed_at > now() - interval '30 days';
    if n >= 3 then
      update public.pharmacies set status = 'hidden' where id = ph and status = 'approved';
      hidden := found;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'pharmacy_hidden', hidden);
end $$;

-- =====================================================================================  20  shortage report
create or replace function public.shortage_report(p_token text, p_month date)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare m0 date := date_trunc('month', p_month)::date;
begin                                                                          -- 20.1, 20.3
  perform public._need(p_token, 'admin');
  return jsonb_build_object('month', to_char(m0, 'YYYY-MM'), 'rows', coalesce((select jsonb_agg(x order by x->>'area', (x->>'not_found')::int desc) from (
    select jsonb_build_object('area', coalesce(s.area, 'Unknown'), 'medicine', coalesce(m.trade_name || ' ' || m.strength, s.query),
             'searches', count(*), 'not_found', count(*) filter (where not s.found)) x
      from public.searches s left join public.medicines m on m.id = s.medicine_id
     where s.created_at >= m0 and s.created_at < (m0 + interval '1 month')
     group by coalesce(s.area, 'Unknown'), coalesce(m.trade_name || ' ' || m.strength, s.query)
    having count(*) filter (where not s.found) > 0) q), '[]'));
end $$;

-- =====================================================================================  public pharmacy info for patients
create or replace function public.pharmacy_stock(p_token text, p_pharmacy uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._me(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
           'status', s.status, 'rx_only', m.rx_only) order by m.trade_name)
    from public.stock s join public.medicines m on m.id = s.medicine_id where s.pharmacy_id = p_pharmacy), '[]');
end $$;

-- only the public functions can be called from the website; the helpers stay private
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if left(f.proname, 1) <> '_' and f.proname <> 'expire_old' then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end $$;
