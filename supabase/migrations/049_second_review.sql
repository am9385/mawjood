-- 4B.1: what the second review of phases 0 to 4 found. Every point has a test in dev/tests/review.test.mjs.

-- 1. The log in and an empty password: the check always gives a clear yes or no.
create or replace function public.login(p_phone text, p_password text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
AS $$
declare u public.users;
begin                                                                          -- 2.1
  select * into u from public.users where phone = p_phone;
  if not found then raise exception 'Wrong phone number or password.'; end if;
  if u.locked_until is not null and u.locked_until > now() then                 -- 2.4
    raise exception 'This account is locked for % more minutes after 5 wrong attempts.',
      ceil(extract(epoch from u.locked_until - now()) / 60);
  end if;
  if crypt(coalesce(p_password, ''), u.pass_hash) is distinct from u.pass_hash then
    if u.failed_logins + 1 >= 5 then
      update public.users set failed_logins = 0, locked_until = now() + interval '15 minutes' where id = u.id;
      return jsonb_build_object('error', 'Wrong password 5 times. The account is locked for 15 minutes.');
    end if;
    update public.users set failed_logins = failed_logins + 1 where id = u.id;
    return jsonb_build_object('error', 'Wrong phone number or password.');
  end if;
  if u.role <> 'admin' and public._is_demo(u.phone) and not public._demo() then
    return jsonb_build_object('error', 'The demo is off. Create your own account.');
  end if;
  if not u.phone_verified and not u.email_verified then
    return jsonb_build_object('error', 'Please write the code we sent to your email first.', 'verify', true);
  end if;
  update public.users set failed_logins = 0, locked_until = null where id = u.id;
  return jsonb_build_object('token', public._new_session(u.id), 'role', u.role, 'name', u.full_name, 'needs_email', public._needs_email(u));
end $$;

-- 2. The page "add your email" is for accounts without one. A stolen session could use it to move the account to another address.
create or replace function public.start_email(p_token text, p_email text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
AS $$
declare u public.users := public._me(p_token);
begin
  if public._is_demo(u.phone) then raise exception 'A shared demo account needs no email.'; end if;
  if u.email_verified then raise exception 'This account already has a confirmed email.'; end if;
  return public._new_code(u.phone, 'email', public._email(p_email));
end $$;

-- 3. A deleted account has no phone: "null" took it out of the usage numbers.
create or replace function public._is_demo(p_phone text)
 returns boolean
 language sql
 IMMUTABLE
 set search_path to 'public'
AS $$
  select coalesce(p_phone ~ '^010000000[0-9]{2}$', false);
$$;

-- 4. The route. "pen" is inside "susPENsion", so a suspension counted as an injection, and an ampoule, a syringe, a nebuliser liquid and a
--    solution counted as "by mouth" like a tablet. Now only known forms are "by mouth", and an unknown form fits only itself.
create or replace function public._route(p_form text) returns text language sql immutable set search_path to 'public' as $$
  select case
    when p_form ~* '\meye|ophthalm' then 'eye'
    when p_form ~* '\mear\M|\motic' then 'ear'
    when p_form ~* 'nasal|\mnose' then 'nose'
    when p_form ~* 'vagina|pessar' then 'vaginal'
    when p_form ~* '\msupp|rectal|enema' then 'rectal'
    when p_form ~* 'nebuli' then 'nebuliser'
    when p_form ~* 'inhal' then 'lungs'
    when p_form ~* 'oral gel|mouth|lozenge' then 'mouth'
    when p_form ~* 'cream|ointment|lotion|^gel$|topical|^spray$' then 'skin'
    when p_form ~* '\minj|\mvial|\mpens?\M|syringe|cartridge' then 'injection'
    when p_form ~* '\mtab|\mcap|effervescent|sachet|syrup|suspension|elixir|\moral\M|\mdrops?\M' then 'by mouth'
    else lower(trim(coalesce(p_form, ''))) end      -- Ampoule, Solution, Patch and new forms: only the same form
$$;

-- 5. More names of slow release.
create or replace function public._slow(p_trade text, p_pack text) returns boolean language sql immutable as $$
  select coalesce(p_trade, '') ~* '(\m(xr|sr|mr|cr|er|xl|xt|pr|la|zok|oros|chrono|depot)|retard|contin)\M'
      or coalesce(p_pack, '') ~* '(modified|extended|sustained|prolonged|controlled|slow)[- ]release'
$$;

-- 6. "21 tablets", "Combination" or the grams of a tube are the size of the pack and not the dose: such a medicine has no safe alternative.
create function public._dose(p_strength text, p_form text) returns text language sql immutable set search_path to 'public' as $$
  select case when p_strength ~* '[0-9]\s*(mg|mcg|µg|iu|mmol|meq|units?\M|%)' or (p_strength ~* '[0-9]\s*g\M' and public._route(p_form) <> 'skin')
              then public._norm_strength(p_strength) end
$$;
revoke all on function public._dose(text, text) from public, anon, authenticated;

-- The one place that says "another strength may be offered with the warning" (family) and "this can be given instead" (same).
create function public._same_family(a public.medicines, b public.medicines) returns boolean language sql immutable set search_path to 'public' as $$
  select a.id <> b.id and a.on_market and not a.needs_review and not b.needs_review and lower(a.active_ingredient) = lower(b.active_ingredient)
     and public._route(a.form) = public._route(b.form)
     and public._slow(a.trade_name, concat_ws(' ', a.price_pack, a.form)) = public._slow(b.trade_name, concat_ws(' ', b.price_pack, b.form))
$$;
create function public._same_medicine(a public.medicines, b public.medicines) returns boolean language sql immutable set search_path to 'public' as $$
  select public._same_family(a, b) and coalesce(public._dose(a.strength, a.form) = public._dose(b.strength, b.form), false)
$$;
revoke all on function public._same_family(public.medicines, public.medicines), public._same_medicine(public.medicines, public.medicines) from public, anon, authenticated;

create or replace function public._alternatives(p_med bigint, p_lat double precision, p_lng double precision, p_radius_km double precision)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public', 'extensions'
AS $$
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
           where public._same_medicine(m, o)
           limit 8) x;
$$;

create or replace function public._other_strengths(p_med bigint, p_lat double precision, p_lng double precision)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public', 'extensions'
AS $$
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
           where public._same_family(m, o) and public._norm_strength(m.strength) <> public._norm_strength(o.strength)
           limit 4) x;
$$;

create or replace function public.prescription_plan(p_token text, p_items jsonb, p_lat double precision, p_lng double precision)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
AS $$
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
                  where public._same_medicine(m2, m) limit 3) q),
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
               where public._same_medicine(m2, m)
               limit 5) q),
           'other_strengths', public._other_strengths(m.id, p_lat, p_lng))), '[]')
    into missing from public.medicines m where m.id = any(ids) and not (m.id = any(ok));

  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)
  select uid, m.id, m.trade_name, ar, p_lat, p_lng, m.id = any(loc_ok) from public.medicines m where m.id = any(ids);

  return jsonb_build_object('items', items, 'all_in_one', one, 'split', split, 'closer', closer, 'not_local', not_local,
                            'far_groups', far_groups, 'missing', missing, 'city', city);
end $$;

-- 7. Few packs are packs too: patients who wait were told only for "available", never for "low".
create or replace function public.set_stock(p_token text, p_medicine bigint, p_status text, p_quantity integer, p_strips integer DEFAULT 0)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
AS $$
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
  if p_status <> 'out' and coalesce(old, 'out') = 'out' then sent := public._send_alerts(ph, p_medicine); end if;
  return jsonb_build_object('ok', true, 'alerts_sent', sent);
end $$;

-- 8. The file of a pharmacy program counts the shelf, with the packs that wait there for open orders. They were free to sell a second time.
--    Our own template (no medicine_id) already asks for what is free, so it stays as it is.
create or replace function public.upload_stock(p_token text, p_columns text[], p_rows jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
AS $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid; col text; r jsonb; mid bigint; st text; label text; q text; l text;
        hp int; hs int; spp int; amount int; kept int := 0; updated int := 0; unmatched jsonb := '[]'; bad jsonb := '[]';
begin                                                                          -- 14.1 - 14.3
  select id into ph from public.pharmacies where owner_id = uid and status = 'approved';
  if ph is null then raise exception 'Your pharmacy is not approved yet.'; end if;
  foreach col in array array['trade_name', 'strength', 'status', 'quantity'] loop
    if not col = any (p_columns) then raise exception 'The file is missing the column "%".', col; end if;
  end loop;
  for r in select e.value from jsonb_array_elements(p_rows) e order by e.value->>'medicine_id' loop
    st := lower(trim(r->>'status')); q := coalesce(trim(r->>'quantity'), ''); l := coalesce(trim(r->>'strips'), '');
    if st = 'out of stock' then st := 'out'; end if;
    label := coalesce(r->>'trade_name', '?') || ' ' || coalesce(r->>'strength', '');
    select id into mid from public.medicines
     where (not r ? 'medicine_id' or id::text = r->>'medicine_id') and lower(trade_name) = lower(trim(r->>'trade_name')) and lower(strength) = lower(trim(r->>'strength')) limit 1;
    if mid is null then unmatched := unmatched || to_jsonb(label); continue; end if;
    if st is null or st not in ('available', 'low', 'out') or q !~ '^[0-9]{0,6}$' or l !~ '^[0-9]{0,4}$'
       or (st <> 'out' and coalesce(nullif(q, '')::int, 0) = 0 and coalesce(nullif(l, '')::int, 0) = 0) then
      bad := bad || to_jsonb(label); continue;
    end if;
    if r ? 'medicine_id' and st <> 'out' then
      select coalesce(sum(packs) filter (where unit <> 'strip'), 0), coalesce(sum(packs) filter (where unit = 'strip'), 0) into hp, hs
        from public.reservations where pharmacy_id = ph and medicine_id = mid and held and status in ('accepted', 'on_the_way');
      if hp + hs > 0 then
        select coalesce(strips_per_pack, 1) into spp from public.medicines where id = mid;
        amount := greatest(0, coalesce(nullif(q, '')::int, 0) * spp + case when spp > 1 then coalesce(nullif(l, '')::int, 0) else 0 end - hp * spp - hs);
        kept := kept + 1;
        if amount = 0 then                                                      -- all of it is for open orders; a cancelled one opens it again
          insert into public.stock (pharmacy_id, medicine_id, status, quantity, strips, before_out, updated_at) values (ph, mid, 'out', 0, 0, st, now())
          on conflict (pharmacy_id, medicine_id) do update set status = 'out', quantity = 0, strips = 0, before_out = excluded.before_out, updated_at = now();
          updated := updated + 1; continue;
        end if;
        q := (amount / spp)::text; l := (amount % spp)::text;
        if amount / spp < 3 then st := 'low'; end if;
      end if;
    end if;
    begin
      perform public.set_stock(p_token, mid, st, nullif(q, '')::int, nullif(l, '')::int);
      updated := updated + 1;
    exception when raise_exception then bad := bad || to_jsonb(label);           -- strips only, of a medicine that has no strips
    end;
  end loop;
  return jsonb_build_object('updated', updated, 'held', kept, 'not_matched', jsonb_array_length(unmatched), 'not_matched_rows', unmatched, 'bad_rows', bad);  -- 14.2
end $$;

-- 9. Two orders of one patient at the same moment could pass the limit of 20, and an order could land in an account that was just deleted.
create or replace function public.place_order(p_token text, p_pharmacy uuid, p_medicine bigint, p_qty integer, p_photo text, p_unit text DEFAULT 'pack'::text, p_fulfil text DEFAULT 'pickup'::text, p_address text DEFAULT NULL::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
AS $$
declare uid uuid := public._need(p_token, 'patient'); s public.stock; ph public.pharmacies; m public.medicines;
  pid uuid; rid uuid; code text; unit text := coalesce(nullif(p_unit, ''), 'pack'); fulfil text := coalesce(nullif(p_fulfil, ''), 'pickup');
  most int; opened int := 0; total numeric; fee numeric; how text; km double precision; days int; shipto text;
begin
  perform 1 from public.users where id = uid and deleted_at is null for no key update;   -- one order of a patient at a time
  if not found then raise exception 'Please log in again.'; end if;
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

-- 10. The clean-up runs inside many calls. Two at once waited for each other, or stopped each other. Now the second one skips it.
create or replace function public.expire_old()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
AS $$
declare n int := 0; r record; h int; mname text; pname text; owner uuid;
begin
  if not pg_try_advisory_xact_lock(hashtext('expire_old')) then return 0; end if;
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
  perform public._forget_old();
  return n;
end $$;
