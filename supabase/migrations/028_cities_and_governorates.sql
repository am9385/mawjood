-- 028: Mawjood serves two cities (Alexandria and Cairo). When a medicine is not in the patient's city, the search
-- goes on to the governorates around it, nearest first, and the order can be shipped (US-37, US-38, US-39).
-- The pharmacies added here are demo pharmacies, like the 21 demo pharmacies of Alexandria.

create table if not exists public.governorates (
  name    text primary key,
  name_ar text not null,
  lat     double precision not null,
  lng     double precision not null,
  is_city boolean not null default false      -- a city Mawjood covers fully, with all its districts
);
alter table public.governorates enable row level security;
insert into public.governorates (name, name_ar, lat, lng, is_city) values
  ('Alexandria', 'الإسكندرية', 31.2001, 29.9187, true),
  ('Cairo', 'القاهرة', 30.0444, 31.2357, true),
  ('Giza', 'الجيزة', 30.0131, 31.2089, false),
  ('Beheira', 'البحيرة', 31.0341, 30.4682, false),
  ('Kafr El Sheikh', 'كفر الشيخ', 31.1107, 30.9388, false),
  ('Gharbia', 'الغربية', 30.7865, 31.0004, false),
  ('Menoufia', 'المنوفية', 30.5590, 31.0100, false),
  ('Dakahlia', 'الدقهلية', 31.0409, 31.3785, false),
  ('Matrouh', 'مطروح', 31.3543, 27.2373, false)
on conflict (name) do update set name_ar = excluded.name_ar, lat = excluded.lat, lng = excluded.lng, is_city = excluded.is_city;

alter table public.pharmacies add column if not exists governorate text references public.governorates(name);
update public.pharmacies set governorate = 'Alexandria' where governorate is null;
alter table public.reservations add column if not exists ship_days integer;
alter table public.reservations drop constraint if exists reservations_fulfil_check;
alter table public.reservations add constraint reservations_fulfil_check check (fulfil in ('pickup', 'delivery', 'shipping'));

-- the city of a point: the nearest city Mawjood covers (Alexandria or Cairo)
create or replace function public._city_of(p_lat double precision, p_lng double precision)
returns text language sql stable set search_path = public as $$
  select name from public.governorates where is_city order by public._km(p_lat, p_lng, lat, lng) limit 1;
$$;

-- shipping to another governorate (39.2): 25 EGP + 0.25 EGP a km, rounded up to 5, at least 40; 1 to 3 days
create or replace function public._ship_fee(p_km double precision)
returns numeric language sql immutable set search_path = public as $$
  select greatest(40, ceil((25 + 0.25 * coalesce(p_km, 100)) / 5) * 5)::numeric
$$;
create or replace function public._ship_days(p_km double precision)
returns integer language sql immutable set search_path = public as $$
  select case when coalesce(p_km, 100) <= 120 then 1 when p_km <= 300 then 2 else 3 end
$$;

-- a new pharmacy belongs to the city of its pin
create or replace function public._pharmacy_governorate() returns trigger language plpgsql set search_path = public as $$
begin
  if new.governorate is null then new.governorate := public._city_of(new.lat, new.lng); end if;
  return new;
end $$;
drop trigger if exists pharmacy_governorate on public.pharmacies;
create trigger pharmacy_governorate before insert on public.pharmacies for each row execute function public._pharmacy_governorate();

-- ---------------------------------------------------------------- demo pharmacies of Cairo and the governorates
do $$
declare hash text; r record; uid uuid; pid uuid; src uuid; i int := 0;
begin
  select pass_hash into hash from public.users where phone = '01000000004';
  for r in select * from (values
    ('01000000030', 'Ayman Farouk', 'Talaat Harb Pharmacy', 'Talaat Harb St, Downtown, Cairo', '0223900130', 'Downtown', 30.0485, 31.2394, 'Cairo', '24 hours'),
    ('01000000031', 'Nevine Raafat', 'Zamalek Pharmacy', '26th of July St, Zamalek, Cairo', '0223900131', 'Zamalek', 30.0626, 31.2196, 'Cairo', '9 AM - 2 AM'),
    ('01000000032', 'Hazem Sabry', 'Qasr El Aini Pharmacy', 'Qasr El Aini St, Garden City, Cairo', '0223900132', 'Garden City', 30.0348, 31.2338, 'Cairo', '24 hours'),
    ('01000000033', 'Rasha Galal', 'Sayeda Zeinab Pharmacy', 'Port Said St, Sayeda Zeinab, Cairo', '0223900133', 'Sayeda Zeinab', 30.0297, 31.2433, 'Cairo', '9 AM - 1 AM'),
    ('01000000034', 'Adel Morsy', 'Amr Ibn El Aas Pharmacy', 'Amr Ibn El Aas St, Old Cairo, Cairo', '0223900134', 'Old Cairo', 30.0083, 31.2317, 'Cairo', '10 AM - 12 AM'),
    ('01000000035', 'Ghada Fikry', 'Abbassia Pharmacy', 'Abbassia St, Abbassia, Cairo', '0223900135', 'Abbassia', 30.0720, 31.2836, 'Cairo', '24 hours'),
    ('01000000036', 'Tarek Shawky', 'Korba Pharmacy', 'Baghdad St, Korba, Heliopolis, Cairo', '0223900136', 'Heliopolis', 30.0905, 31.3237, 'Cairo', '9 AM - 2 AM'),
    ('01000000037', 'Yasmine Hamdy', 'Abbas El Akkad Pharmacy', 'Abbas El Akkad St, Nasr City, Cairo', '0223900137', 'Nasr City', 30.0590, 31.3407, 'Cairo', '24 hours'),
    ('01000000038', 'Sameh Eid', 'Ain Shams Pharmacy', 'Ahmed Esmat St, Ain Shams, Cairo', '0223900138', 'Ain Shams', 30.1306, 31.3289, 'Cairo', '9 AM - 1 AM'),
    ('01000000039', 'Marwa Anwar', 'Shubra Pharmacy', 'Shubra St, Shubra, Cairo', '0223900139', 'Shubra', 30.0920, 31.2440, 'Cairo', '10 AM - 2 AM'),
    ('01000000040', 'Hossam Badr', 'El Marg Pharmacy', 'El Marg St, El Marg, Cairo', '0223900140', 'El Marg', 30.1530, 31.3355, 'Cairo', '9 AM - 12 AM'),
    ('01000000041', 'Heba Wahba', 'Maadi Pharmacy', 'Road 9, Maadi, Cairo', '0223900141', 'Maadi', 29.9606, 31.2575, 'Cairo', '24 hours'),
    ('01000000042', 'Islam Ragab', 'Mokattam Pharmacy', 'Street 9, Mokattam, Cairo', '0223900142', 'Mokattam', 30.0209, 31.3021, 'Cairo', '9 AM - 1 AM'),
    ('01000000043', 'Dalia Saad', 'Fifth Settlement Pharmacy', '90th St, Fifth Settlement, New Cairo', '0223900143', 'New Cairo', 30.0233, 31.4636, 'Cairo', '24 hours'),
    ('01000000044', 'Mostafa Helmy', 'Helwan Pharmacy', 'Mansour St, Helwan, Cairo', '0223900144', 'Helwan', 29.8496, 31.3337, 'Cairo', '9 AM - 12 AM'),
    ('01000000050', 'Ola Mahmoud', 'Dokki Pharmacy', 'Tahrir St, Dokki, Giza', '0233900150', 'Dokki', 30.0385, 31.2120, 'Giza', '24 hours'),
    ('01000000051', 'Basem Naguib', 'Haram Pharmacy', 'Al Haram St, Haram, Giza', '0233900151', 'Haram', 29.9920, 31.1650, 'Giza', '9 AM - 2 AM'),
    ('01000000052', 'Fatma Abdelaziz', 'Damanhour Pharmacy', 'Abdel Salam El Shazly St, Damanhour, Beheira', '0453300152', 'Damanhour', 31.0365, 30.4690, 'Beheira', '9 AM - 1 AM'),
    ('01000000053', 'Gamal Shehata', 'Kafr El Sheikh Pharmacy', 'El Geish St, Kafr El Sheikh', '0473200153', 'Kafr El Sheikh', 31.1113, 30.9400, 'Kafr El Sheikh', '9 AM - 12 AM'),
    ('01000000054', 'Reem Atef', 'Tanta Pharmacy', 'El Bahr St, Tanta, Gharbia', '0403300154', 'Tanta', 30.7880, 31.0010, 'Gharbia', '24 hours'),
    ('01000000055', 'Wael Hegazy', 'Shebin El Kom Pharmacy', 'Gamal Abdel Nasser St, Shebin El Kom, Menoufia', '0482300155', 'Shebin El Kom', 30.5585, 31.0120, 'Menoufia', '9 AM - 1 AM'),
    ('01000000056', 'Nahla Sherif', 'Mansoura Pharmacy', 'El Gomhoria St, Mansoura, Dakahlia', '0502300156', 'Mansoura', 31.0420, 31.3790, 'Dakahlia', '24 hours'),
    ('01000000057', 'Sayed Abdelrahman', 'Marsa Matrouh Pharmacy', 'Alexandria St, Marsa Matrouh', '0464900157', 'Marsa Matrouh', 31.3540, 27.2400, 'Matrouh', '9 AM - 12 AM')
  ) v(phone, owner, pname, addr, pphone, area, lat, lng, gov, hours) loop
    if exists (select 1 from public.users where phone = r.phone) then continue; end if;
    insert into public.users (full_name, phone, area, role, pass_hash, phone_verified)
    values (r.owner, r.phone, r.area, 'pharmacist', hash, true) returning id into uid;
    insert into public.pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, status, delivers, delivery_fee, delivery_km, governorate)
    values (uid, r.pname, r.addr, r.pphone, r.hours, r.area, r.lat, r.lng, 'approved', true, 20, 7, r.gov) returning id into pid;
    -- the stock is copied from one of the Alexandria demo pharmacies, so every city has a full demo stock
    select p.id into src from public.pharmacies p join public.users u on u.id = p.owner_id
     where p.governorate = 'Alexandria' and public._is_demo(u.phone) order by u.phone offset (i % 21) limit 1;
    insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
    select pid, s.medicine_id, s.status, s.quantity, now() - make_interval(hours => (2 + (abs(hashtext(r.pname)) + s.medicine_id) % 30)::int)
      from public.stock s where s.pharmacy_id = src;
    i := i + 1;
  end loop;
end $$;

-- ---------------------------------------------------------------- scarce medicines for the demo
-- Mixtard 30 and Marevan are out in all of Alexandria now, but some pharmacies outside it have them.
-- Aricept and Diamicron (learned from the web) are found only outside Alexandria.
update public.stock s set status = 'out', quantity = 0, updated_at = now() - interval '3 hours'
  from public.pharmacies p where p.id = s.pharmacy_id and p.governorate = 'Alexandria'
   and s.medicine_id in (select id from public.medicines where trade_name in ('Mixtard 30', 'Marevan'));
insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
select p.id, m.id, 'available', 6, now() - interval '5 hours'
  from public.pharmacies p join public.medicines m on (
       (m.trade_name = 'Mixtard 30' and p.name in ('Damanhour Pharmacy', 'Tanta Pharmacy', 'Korba Pharmacy', 'Maadi Pharmacy'))
    or (m.trade_name = 'Marevan' and p.name in ('Kafr El Sheikh Pharmacy', 'Mansoura Pharmacy', 'Talaat Harb Pharmacy', 'Dokki Pharmacy'))
    or (m.trade_name = 'Aricept' and p.name in ('Korba Pharmacy', 'Mansoura Pharmacy', 'Abbas El Akkad Pharmacy'))
    or (m.trade_name = 'Diamicron' and p.name in ('Damanhour Pharmacy', 'Talaat Harb Pharmacy')))
on conflict (pharmacy_id, medicine_id) do update set status = 'available', quantity = 6, updated_at = excluded.updated_at;
