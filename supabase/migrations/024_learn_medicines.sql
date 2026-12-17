-- 024: the catalog grows by itself.
-- When a patient searches for a medicine that is not in the catalog, the edge function learn-medicine looks it up on the web
-- (Gemini with Google Search, then the medicine's page on dwaprices.com for the official price and the pack photo) and adds it.
-- New medicines are marked auto_added and needs_review until the admin opens and saves them.
-- Also: search finds medicines that left the market, and the alternatives (same active ingredient and strength)
-- now come with price, photo and the nearest pharmacy that has them anywhere in Alexandria.

alter table public.medicines add column if not exists auto_added boolean not null default false;
alter table public.medicines add column if not exists needs_review boolean not null default false;
alter table public.medicines add column if not exists added_from text;

create table if not exists public.medicine_lookups (
  id          bigint generated always as identity primary key,
  patient_id  uuid references public.users(id) on delete set null,
  query       text not null,
  at          timestamptz not null default now(),
  medicine_id bigint references public.medicines(id) on delete set null,
  ok          boolean,
  note        text
);
alter table public.medicine_lookups enable row level security;
create index if not exists medicine_lookups_q on public.medicine_lookups (lower(query), at desc);
create index if not exists medicine_lookups_p on public.medicine_lookups (patient_id, at desc);
create index if not exists medicine_lookups_m on public.medicine_lookups (medicine_id);

-- same strength written in different ways: "200mg", "200 mg", "200 MG"
create or replace function public._norm_strength(s text) returns text language sql immutable set search_path = public as $$
  select lower(regexp_replace(coalesce(s, ''), '\s+', '', 'g'))
$$;

-- service role only: checks the patient, a daily limit, and whether this name was already looked up
create or replace function public.learn_start(p_token text, p_query text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); q text := trim(coalesce(p_query, '')); n int; mid bigint; lid bigint;
begin
  if length(q) < 3 or length(q) > 60 then raise exception 'Write the medicine name (3 to 60 letters).'; end if;
  select id into mid from public.medicines
   where lower(trade_name) = lower(q) or lower(trade_name || ' ' || strength) = lower(q) or name_ar = q limit 1;
  if mid is not null then return jsonb_build_object('medicine_id', mid); end if;
  select medicine_id into mid from public.medicine_lookups
   where lower(query) = lower(q) and ok and medicine_id is not null order by at desc limit 1;
  if mid is not null then return jsonb_build_object('medicine_id', mid); end if;
  if exists (select 1 from public.medicine_lookups where lower(query) = lower(q) and ok = false and at > now() - interval '1 day') then
    raise exception 'We looked for this name today and could not find a medicine sold in Egypt with it.';
  end if;
  select count(*) into n from public.medicine_lookups where patient_id = uid and at > now() - interval '1 day';
  if n >= 15 then raise exception 'You can look up 15 new medicines a day.'; end if;
  insert into public.medicine_lookups (patient_id, query) values (uid, q) returning id into lid;
  return jsonb_build_object('lookup_id', lid,
    'categories', (select coalesce(jsonb_agg(distinct category), '[]') from public.medicines where category is not null));
end $$;
revoke all on function public.learn_start(text, text) from public, anon, authenticated;
grant execute on function public.learn_start(text, text) to service_role;

-- service role only: saves one medicine that was found (or returns the one already in the catalog)
create or replace function public.learn_save(p_lookup bigint, p_med jsonb)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare mid bigint; q text;
begin
  select query into q from public.medicine_lookups where id = p_lookup;
  if q is null then raise exception 'Unknown lookup.'; end if;
  select id into mid from public.medicines
   where lower(trade_name) = lower(p_med->>'trade_name') and _norm_strength(strength) = _norm_strength(p_med->>'strength')
     and lower(form) = lower(p_med->>'form');
  if mid is null then
    insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only, category, name_ar, images,
                                  price, price_pack, price_year, price_source, price_checked, strips_per_pack, on_market,
                                  auto_added, needs_review, added_from)
    values (p_med->>'trade_name', p_med->>'active_ingredient', p_med->>'strength', p_med->>'form',
            coalesce((p_med->>'rx_only')::boolean, false), nullif(p_med->>'category', ''), nullif(p_med->>'name_ar', ''),
            coalesce(p_med->'images', '[]'::jsonb), nullif(p_med->>'price', '')::numeric, nullif(p_med->>'pack', ''),
            to_char(now(), 'YYYY-MM-DD'), nullif(p_med->>'source', ''), current_date,
            case when (p_med->>'strips_per_pack') ~ '^\d+$' and (p_med->>'strips_per_pack')::int between 2 and 20
                 then (p_med->>'strips_per_pack')::int end,
            true, true, true, q)
    returning id into mid;
  end if;
  return mid;
end $$;
revoke all on function public.learn_save(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.learn_save(bigint, jsonb) to service_role;

create or replace function public.learn_finish(p_lookup bigint, p_medicine bigint, p_note text)
returns void language sql security definer set search_path = public as $$
  update public.medicine_lookups set medicine_id = p_medicine, ok = p_medicine is not null, note = left(p_note, 300) where id = p_lookup;
$$;
revoke all on function public.learn_finish(bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.learn_finish(bigint, bigint, text) to service_role;

-- the admin saving a medicine means it was checked
create or replace function public.save_medicine(p_token text, p_id bigint, p_trade text, p_active text, p_strength text, p_form text, p_rx boolean,
  p_category text default null, p_name_ar text default null, p_images jsonb default null, p_price numeric default null,
  p_price_pack text default null, p_strips integer default null)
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
           strips_per_pack = p_strips, needs_review = false
     where id = p_id returning id into nid;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
exception when unique_violation then
  raise exception 'This medicine is already in the catalog.';
end $$;

-- alternatives: same active ingredient and strength (written in any way), on the market, with price, photo
-- and the nearest pharmacy in Alexandria that has it now
create or replace function public._alternatives(p_med bigint, p_lat double precision, p_lng double precision, p_radius_km double precision)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(a order by (a->>'pharmacies_nearby')::int desc, (a->>'nearest_km')::numeric nulls last, a->>'trade_name'), '[]')
    from (select jsonb_build_object('id', m.id, 'trade_name', m.trade_name, 'strength', m.strength, 'form', m.form,
                   'name_ar', m.name_ar, 'price', m.price, 'images', m.images, 'rx_only', m.rx_only,
                   'pharmacies_nearby', (select count(*) from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                       where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                         and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km),
                   'nearest_name', near.name, 'nearest_km', round(near.km::numeric, 1)) a
            from public.medicines m join public.medicines o on o.id = p_med
            left join lateral (select p.name, public._km(p_lat, p_lng, p.lat, p.lng) km
                                 from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
                                where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                                order by 2 limit 1) near on true
           where m.on_market and m.id <> o.id and lower(m.active_ingredient) = lower(o.active_ingredient)
             and public._norm_strength(m.strength) = public._norm_strength(o.strength)
           limit 8) x;
$$;
revoke all on function public._alternatives(bigint, double precision, double precision, double precision) from public, anon, authenticated;

create or replace function public.search_medicine(p_token text, p_query text, p_lat double precision, p_lng double precision,
  p_radius_km double precision default 5, p_medicine bigint default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); med public.medicines; results jsonb; alts jsonb; ar text; q text := trim(coalesce(p_query, ''));
begin
  if q = '' and p_medicine is null then raise exception 'Please write the medicine name.'; end if;
  if p_medicine is not null then
    select * into med from public.medicines where id = p_medicine;
  end if;
  if med.id is null then
    select * into med from public.medicines
     where on_market and (trade_name ilike q || '%' or active_ingredient ilike q || '%' or trade_name ilike '%' || q || '%'
        or name_ar like '%' || q || '%')
     order by (lower(trade_name) = lower(q)) desc, (name_ar = q) desc, (trade_name ilike q || '%') desc,
              (form in ('Tablets', 'Capsules')) desc, trade_name, id
     limit 1;
  end if;
  if med.id is null then                     -- a medicine that left the market: show it and the alternatives
    select * into med from public.medicines
     where not on_market and (trade_name ilike q || '%' or trade_name ilike '%' || q || '%' or name_ar like '%' || q || '%')
     order by (lower(trade_name) = lower(q)) desc, trade_name, id limit 1;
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
     where med.on_market and s.medicine_id = med.id and s.status in ('available', 'low') and p.status = 'approved'
       and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km) q2;
  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)
  values (uid, med.id, q, ar, p_lat, p_lng, jsonb_array_length(results) > 0);
  alts := case when jsonb_array_length(results) = 0 then public._alternatives(med.id, p_lat, p_lng, p_radius_km) else '[]'::jsonb end;
  return jsonb_build_object('medicine', to_jsonb(med), 'results', results, 'alternatives', alts);
end $$;

-- 024b (applied as learn_medicines_refresh): a medicine that was added without a web page (no official price or photo)
-- is looked up again the next time someone searches for it, and the page data then fills it in.
create or replace function public.learn_start(p_token text, p_query text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); q text := trim(coalesce(p_query, '')); n int; mid bigint; lid bigint; weak boolean;
begin
  if length(q) < 3 or length(q) > 60 then raise exception 'Write the medicine name (3 to 60 letters).'; end if;
  select id, auto_added and coalesce(price_source, '') not like 'http%' into mid, weak from public.medicines
   where lower(trade_name) = lower(q) or lower(trade_name || ' ' || strength) = lower(q) or name_ar = q
   order by auto_added limit 1;
  if mid is null then
    select l.medicine_id, m.auto_added and coalesce(m.price_source, '') not like 'http%' into mid, weak
      from public.medicine_lookups l join public.medicines m on m.id = l.medicine_id
     where lower(l.query) = lower(q) and l.ok order by l.at desc limit 1;
  end if;
  if mid is not null and not (weak and not exists (select 1 from public.medicine_lookups
       where medicine_id = mid and at > now() - interval '1 hour')) then
    return jsonb_build_object('medicine_id', mid);
  end if;
  if exists (select 1 from public.medicine_lookups where lower(query) = lower(q) and ok = false and at > now() - interval '1 day') then
    raise exception 'We looked for this name today and could not find a medicine sold in Egypt with it.';
  end if;
  select count(*) into n from public.medicine_lookups where patient_id = uid and at > now() - interval '1 day';
  if n >= 15 then raise exception 'You can look up 15 new medicines a day.'; end if;
  insert into public.medicine_lookups (patient_id, query) values (uid, q) returning id into lid;
  return jsonb_build_object('lookup_id', lid,
    'categories', (select coalesce(jsonb_agg(distinct category), '[]') from public.medicines where category is not null));
end $$;

create or replace function public.learn_save(p_lookup bigint, p_med jsonb)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare mid bigint; q text; weak boolean;
begin
  select query into q from public.medicine_lookups where id = p_lookup;
  if q is null then raise exception 'Unknown lookup.'; end if;
  select id, auto_added and needs_review and coalesce(price_source, '') not like 'http%' into mid, weak from public.medicines
   where lower(trade_name) = lower(p_med->>'trade_name') and _norm_strength(strength) = _norm_strength(p_med->>'strength')
     and lower(form) = lower(p_med->>'form');
  if mid is null then
    -- the same medicine saved before without a page, maybe with another strength or form written by the model
    select id into mid from public.medicines
     where auto_added and needs_review and coalesce(price_source, '') not like 'http%' and lower(trade_name) = lower(p_med->>'trade_name')
       and coalesce(p_med->>'source', '') like 'http%' limit 1;
    weak := mid is not null;
  end if;
  if mid is not null and weak and coalesce(p_med->>'source', '') like 'http%' then
    update public.medicines set active_ingredient = p_med->>'active_ingredient', strength = p_med->>'strength', form = p_med->>'form',
           name_ar = coalesce(nullif(p_med->>'name_ar', ''), name_ar), images = coalesce(p_med->'images', images),
           price = nullif(p_med->>'price', '')::numeric, price_pack = nullif(p_med->>'pack', ''), price_source = p_med->>'source',
           price_year = to_char(now(), 'YYYY-MM-DD'), price_checked = current_date,
           strips_per_pack = case when (p_med->>'strips_per_pack') ~ '^\d+$' and (p_med->>'strips_per_pack')::int between 2 and 20
                                  then (p_med->>'strips_per_pack')::int else strips_per_pack end
     where id = mid;
  elsif mid is null then
    insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only, category, name_ar, images,
                                  price, price_pack, price_year, price_source, price_checked, strips_per_pack, on_market,
                                  auto_added, needs_review, added_from)
    values (p_med->>'trade_name', p_med->>'active_ingredient', p_med->>'strength', p_med->>'form',
            coalesce((p_med->>'rx_only')::boolean, false), nullif(p_med->>'category', ''), nullif(p_med->>'name_ar', ''),
            coalesce(p_med->'images', '[]'::jsonb), nullif(p_med->>'price', '')::numeric, nullif(p_med->>'pack', ''),
            to_char(now(), 'YYYY-MM-DD'), nullif(p_med->>'source', ''), current_date,
            case when (p_med->>'strips_per_pack') ~ '^\d+$' and (p_med->>'strips_per_pack')::int between 2 and 20
                 then (p_med->>'strips_per_pack')::int end,
            true, true, true, q)
    returning id into mid;
  end if;
  return mid;
end $$;

-- 024c (applied as learn_medicines_verified_only): only medicines confirmed on a real web page stay visible.
-- Ones added from the model's memory alone are hidden (on_market = false) until a page confirms them; learn_save then
-- fills them in and shows them again. The off-market search ignores these hidden ones.
update public.medicines set on_market = false where auto_added and coalesce(price_source, '') not like 'http%';
-- learn_save: as 024b, plus "on_market = true" in the update branch.
-- search_medicine: as above, plus "and (on_market or not auto_added)" when a medicine id is given,
-- and "and not auto_added" in the off-market branch.
