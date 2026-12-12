-- 6.1 / US-05: search in Arabic too. Arabic trade names for the catalog, and the search functions look at them.
alter table public.medicines add column if not exists name_ar text;

update public.medicines m set name_ar = v.ar from (values
  ('Panadol','بنادول'), ('Abimol','أبيمول'), ('Cetal','سيتال'), ('Brufen','بروفين'), ('Cataflam','كتافلام'),
  ('Augmentin','أوجمنتين'), ('Hibiotic','هايبيوتك'), ('Megamox','ميجاموكس'), ('Eltroxin','التروكسين'),
  ('Euthyrox','يوثيروكس'), ('Concor','كونكور'), ('Bisocard','بيسوكارد'), ('Glucophage','جلوكوفاج'),
  ('Cidophage','سيدوفاج'), ('Mixtard 30','ميكستارد ٣٠'), ('Insulatard','انسولاتارد'), ('Lantus','لانتوس'),
  ('Nexium','نيكسيوم'), ('Esmatac','إزماتاك'), ('Antinal','أنتينال'), ('Ventolin','فنتولين'), ('Farcolin','فاركولين'),
  ('Zyrtec','زيرتك'), ('Allear','أليير'), ('Lipitor','ليبيتور'), ('Ator','أتور'), ('Plavix','بلافيكس'),
  ('Clopex','كلوبكس'), ('Depakine Chrono','ديباكين كرونو'), ('Tegretol','تجريتول')) v(en, ar)
 where m.trade_name = v.en;

create or replace function public.list_medicines(p_query text default '')
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(m) order by m.trade_name), '[]') from public.medicines m
   where p_query = '' or m.trade_name ilike '%' || p_query || '%' or m.active_ingredient ilike '%' || p_query || '%'
      or m.name_ar like '%' || p_query || '%';
$$;


-- search also matches the Arabic name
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

-- the restock alert says how far the pharmacy is (US-19)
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

revoke all on function public._send_alerts(uuid, bigint) from public, anon, authenticated;
revoke all on function public.list_medicines(text) from public;
grant execute on function public.list_medicines(text) to anon, authenticated;
revoke all on function public.search_medicine(text, text, float8, float8, float8) from public;
grant execute on function public.search_medicine(text, text, float8, float8, float8) to anon, authenticated;
