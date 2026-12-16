-- 006: the demo now covers the whole of Alexandria (all districts), not New Alamein.
-- Moves the 5 sample pharmacies to Alexandria districts, adds 16 more so every district has one,
-- and moves the sample searches and alerts with them (so Local Demand and the Shortage Report still work).
-- The search itself did not change: the app now sends a radius that covers all of Alexandria by default.

-- the shared demo phones are 010000000xx (2 digits) now, so the new pharmacists are protected too
create or replace function public._is_demo(p_phone text) returns boolean
language sql immutable set search_path = public as $$
  select p_phone ~ '^010000000[0-9]{2}$';
$$;

-- 1. the existing pharmacies move to Alexandria districts
update public.pharmacies p set name = v.name, address = v.addr, area = v.area, lat = v.lat, lng = v.lng, phone = v.ph
  from (values
    ('01000000002', 'El Shifa Pharmacy',   'Abu Qir St, Sidi Gaber, Alexandria',            'Sidi Gaber', 31.2192, 29.9425, '035400101'),
    ('01000000004', 'Al Amal Pharmacy',    'Gamal Abdel Nasser St, Miami, Alexandria',      'Miami',      31.2668, 29.9985, '035400102'),
    ('01000000005', 'Bahary Care Pharmacy','Ras El Tin St, Bahary, Alexandria',             'Bahary',     31.2052, 29.8795, '035400103'),
    ('01000000006', 'Smouha Pharmacy',     'Victor Emmanuel Sq, Smouha, Alexandria',        'Smouha',     31.2050, 29.9480, '035400104'),
    ('01000000007', 'Nour Pharmacy',       'Khaled Ibn El Walid St, Louran, Alexandria',    'Louran',     31.2500, 29.9790, '035400105')
  ) v(owner, name, addr, area, lat, lng, ph)
  join public.users u on u.phone = v.owner
 where p.owner_id = u.id;

update public.users u set area = p.area from public.pharmacies p where p.owner_id = u.id;
update public.users set area = 'Sidi Gaber' where phone in ('01000000001', '01000000003');
update public.users set area = 'Smouha' where phone = '01000000008';

-- 2. sixteen more pharmacies, one per district
insert into public.users (full_name, phone, area, role, pass_hash, phone_verified)
select v.n, v.p, v.a, 'pharmacist', extensions.crypt('Mawjood2026', extensions.gen_salt('bf')), true
  from (values ('Youssef Nabil','01000000011','Raml Station'), ('Hoda Samir','01000000012','Mansheya'),
               ('Tamer Ashraf','01000000013','Moharam Bek'), ('Rania Kamal','01000000014','Kafr Abdo'),
               ('Walid Gamal','01000000015','Roushdy'), ('Nada Ehab','01000000016','Stanley'),
               ('Sherif Adel','01000000017','Gleem'), ('Dina Fawzy','01000000018','Cleopatra'),
               ('Mahmoud Reda','01000000019','Sidi Bishr'), ('Amira Hosny','01000000020','Mandara'),
               ('Ehab Lotfy','01000000021','Montaza'), ('Salma Tarek','01000000022','Abu Qir'),
               ('Khaled Mansour','01000000023','Agami'), ('Mariam Sobhy','01000000024','Hanoville'),
               ('Hesham Zaki','01000000025','Dekheila'), ('Nermeen Fouad','01000000026','Ibrahimia')) v(n, p, a)
 where not exists (select 1 from public.users x where x.phone = v.p);

insert into public.pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, license_image, status)
select u.id, v.name, v.addr, v.ph, v.hours, v.area, v.lat, v.lng,
       'data:image/svg+xml;utf8,' || replace(replace(format('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240"><rect width="420" height="240" fill="#f4f4f4" stroke="#333"/><text x="20" y="60" font-size="22" font-family="Arial">Pharmacy License (sample)</text><text x="20" y="110" font-size="18" font-family="Arial">%s</text><text x="20" y="150" font-size="16" font-family="Arial">License no. 2026-%s</text></svg>', v.name, right(v.ph, 3)), '#', '%23'), ' ', '%20'),
       'approved'
  from (values
    ('01000000011','Raml Pharmacy',        'Saad Zaghloul St, Raml Station, Alexandria', '035400111','24 hours',      'Raml Station', 31.2005, 29.9002),
    ('01000000012','Mansheya Pharmacy',    'Orabi Sq, Mansheya, Alexandria',             '035400112','9 AM - 12 AM',  'Mansheya',     31.1985, 29.8930),
    ('01000000013','Moharam Bek Pharmacy', 'El Mahmoudeya St, Moharam Bek, Alexandria',  '035400113','9 AM - 1 AM',   'Moharam Bek',  31.1880, 29.9150),
    ('01000000014','Kafr Abdo Pharmacy',   'Kafr Abdo St, Kafr Abdo, Alexandria',        '035400114','10 AM - 2 AM',  'Kafr Abdo',    31.2290, 29.9560),
    ('01000000015','Roushdy Pharmacy',     'Syria St, Roushdy, Alexandria',              '035400115','24 hours',      'Roushdy',      31.2312, 29.9592),
    ('01000000016','Stanley Pharmacy',     'Corniche Rd, Stanley, Alexandria',           '035400116','9 AM - 2 AM',   'Stanley',      31.2372, 29.9505),
    ('01000000017','Gleem Pharmacy',       'Abu Qir St, Gleem, Alexandria',              '035400117','9 AM - 1 AM',   'Gleem',        31.2412, 29.9625),
    ('01000000018','Cleopatra Pharmacy',   'Port Said St, Cleopatra, Alexandria',        '035400118','24 hours',      'Cleopatra',    31.2210, 29.9335),
    ('01000000019','Sidi Bishr Pharmacy',  'Khaled Ibn El Walid St, Sidi Bishr, Alexandria','035400119','9 AM - 2 AM','Sidi Bishr',   31.2622, 29.9902),
    ('01000000020','Mandara Pharmacy',     'Gamal Abdel Nasser St, Mandara, Alexandria', '035400120','10 AM - 1 AM',  'Mandara',      31.2782, 30.0128),
    ('01000000021','Montaza Pharmacy',     'Montaza Gate Rd, Montaza, Alexandria',       '035400121','9 AM - 12 AM',  'Montaza',      31.2845, 30.0170),
    ('01000000022','Abu Qir Pharmacy',     'Tariq El Geish, Abu Qir, Alexandria',        '035400122','9 AM - 12 AM',  'Abu Qir',      31.3175, 30.0628),
    ('01000000023','Agami Pharmacy',       'Bitash St, Agami, Alexandria',               '035400123','24 hours',      'Agami',        31.0985, 29.7695),
    ('01000000024','Hanoville Pharmacy',   'Hanoville Main St, Agami, Alexandria',       '035400124','10 AM - 2 AM',  'Hanoville',    31.0905, 29.7600),
    ('01000000025','Dekheila Pharmacy',    'El Max Rd, Dekheila, Alexandria',            '035400125','9 AM - 1 AM',   'Dekheila',     31.1240, 29.8205),
    ('01000000026','Ibrahimia Pharmacy',   'Omar Lotfy St, Ibrahimia, Alexandria',       '035400126','24 hours',      'Ibrahimia',    31.2105, 29.9215)
  ) v(owner, name, addr, ph, hours, area, lat, lng)
  join public.users u on u.phone = v.owner
 where not exists (select 1 from public.pharmacies x where x.owner_id = u.id);

-- stock for the new pharmacies, same pattern as the seed; Augmentin is still scarce: only Abu Qir has a few packs,
-- so a 5 km search near the center finds nothing and "All Alexandria" finds it
insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
select p.id, m.id, x.status, case x.status when 'available' then 20 + (x.k * 7) % 30 when 'low' then 2 + x.k % 3 else 0 end,
       now() - make_interval(hours => (3 + (p.rn * 11 + m.id * 5) % 40)::int)
  from (select *, row_number() over (order by name) + 5 as rn from public.pharmacies
         where status = 'approved' and not exists (select 1 from public.stock s where s.pharmacy_id = pharmacies.id)) p
 cross join public.medicines m
 cross join lateral (select (p.rn * 7 + m.id * 3) % 10 as k) kk
 cross join lateral (select kk.k,
        case when m.trade_name = 'Augmentin' and p.area = 'Abu Qir' then 'low'
             when m.trade_name in ('Augmentin', 'Mixtard 30', 'Eltroxin') then 'out'
             when kk.k < 5 then 'available' when kk.k < 7 then 'low' else 'out' end as status) x;

-- 3. sample searches and alerts move with their pharmacies (same shape, new place)
update public.searches set area = 'Sidi Gaber', lat = lat + (31.2192 - 30.8329), lng = lng + (29.9425 - 28.9530)
 where area = 'New Alamein' and lat < 31;
update public.searches set area = 'Miami', lat = lat + (31.2668 - 30.84), lng = lng + (29.9985 - 28.99)
 where area = 'El Alamein' and lat < 31;
update public.searches set area = 'Smouha' where area = 'Alexandria';
update public.searches set area = 'Sidi Gaber' where area is null or area in ('New Alamein', 'El Alamein');
update public.alerts set lat = lat + (31.2192 - 30.8329), lng = lng + (29.9425 - 28.9530) where lat < 31;
