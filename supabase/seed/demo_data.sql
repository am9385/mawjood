-- Demo data for the video and for testing (run once after the migrations).
-- Every demo account uses the password Mawjood2026:
--   Patient 01000000001, Pharmacist 01000000002, Admin 01000000003.
-- Stock, past searches and the report below are sample data, not real pharmacy data.

insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only) values
  ('Panadol','Paracetamol','500 mg','Tablets',false), ('Abimol','Paracetamol','500 mg','Tablets',false),
  ('Cetal','Paracetamol','500 mg','Tablets',false), ('Brufen','Ibuprofen','400 mg','Tablets',false),
  ('Cataflam','Diclofenac potassium','50 mg','Tablets',false),
  ('Augmentin','Amoxicillin + Clavulanic acid','1 g','Tablets',true), ('Hibiotic','Amoxicillin + Clavulanic acid','1 g','Tablets',true),
  ('Megamox','Amoxicillin + Clavulanic acid','1 g','Tablets',true),
  ('Eltroxin','Levothyroxine','50 mcg','Tablets',true), ('Euthyrox','Levothyroxine','50 mcg','Tablets',true),
  ('Concor','Bisoprolol','5 mg','Tablets',true), ('Bisocard','Bisoprolol','5 mg','Tablets',true),
  ('Glucophage','Metformin','850 mg','Tablets',true), ('Cidophage','Metformin','850 mg','Tablets',true),
  ('Mixtard 30','Human insulin','100 IU/ml','Vial',true), ('Insulatard','Human insulin (isophane)','100 IU/ml','Vial',true),
  ('Lantus','Insulin glargine','100 IU/ml','Pen',true),
  ('Nexium','Esomeprazole','40 mg','Tablets',false), ('Esmatac','Esomeprazole','40 mg','Tablets',false),
  ('Antinal','Nifuroxazide','200 mg','Capsules',false),
  ('Ventolin','Salbutamol','100 mcg','Inhaler',true), ('Farcolin','Salbutamol','100 mcg','Inhaler',true),
  ('Zyrtec','Cetirizine','10 mg','Tablets',false), ('Allear','Cetirizine','10 mg','Tablets',false),
  ('Lipitor','Atorvastatin','20 mg','Tablets',true), ('Ator','Atorvastatin','20 mg','Tablets',true),
  ('Plavix','Clopidogrel','75 mg','Tablets',true), ('Clopex','Clopidogrel','75 mg','Tablets',true),
  ('Depakine Chrono','Sodium valproate','500 mg','Tablets',true), ('Tegretol','Carbamazepine','200 mg','Tablets',true);

insert into public.users (full_name, phone, area, role, pass_hash, phone_verified)
select v.n, v.p, v.a, v.r, extensions.crypt('Mawjood2026', extensions.gen_salt('bf')), true
  from (values ('Ahmed Patient','01000000001','New Alamein','patient'), ('Mona Pharmacist','01000000002','New Alamein','pharmacist'),
               ('Mawjood Admin','01000000003','New Alamein','admin'), ('Karim Hassan','01000000004','New Alamein','pharmacist'),
               ('Sara Adel','01000000005','El Alamein','pharmacist'), ('Omar Fathy','01000000006','Alexandria','pharmacist'),
               ('Hany Saleh','01000000007','New Alamein','pharmacist'), ('Laila Mostafa','01000000008','New Alamein','patient')) v(n, p, a, r);

insert into public.pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, license_image, status)
select u.id, v.name, v.addr, v.ph, v.hours, v.area, v.lat, v.lng,
       'data:image/svg+xml;utf8,' || replace(replace(format('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240"><rect width="420" height="240" fill="#f4f4f4" stroke="#333"/><text x="20" y="60" font-size="22" font-family="Arial">Pharmacy License (sample)</text><text x="20" y="110" font-size="18" font-family="Arial">%s</text><text x="20" y="150" font-size="16" font-family="Arial">License no. 2026-%s</text></svg>', v.name, right(v.ph, 3)), '#', '%23'), ' ', '%20'),
       v.st
  from (values ('01000000002','El Shifa Pharmacy','North Coast Rd, Downtown, New Alamein','034600101','9 AM - 2 AM','New Alamein',30.8329,28.9530,'approved'),
               ('01000000004','Al Amal Pharmacy','Towers District, New Alamein','034600102','24 hours','New Alamein',30.8212,28.9395,'approved'),
               ('01000000005','Alamein Care Pharmacy','Main Street, El Alamein','034600103','10 AM - 12 AM','El Alamein',30.8395,28.9902,'approved'),
               ('01000000006','Smouha Pharmacy','Victor Emmanuel Sq, Smouha, Alexandria','035400104','24 hours','Alexandria',31.2140,29.9430,'approved'),
               ('01000000007','Nour Pharmacy','University District, New Alamein','034600105','9 AM - 1 AM','New Alamein',30.8460,28.9640,'pending'))
       v(owner, name, addr, ph, hours, area, lat, lng, st)
  join public.users u on u.phone = v.owner;

-- sample stock: a fixed pattern per pharmacy; Augmentin, Mixtard 30 and Eltroxin are the scarce ones
insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
select p.id, m.id, x.status, case x.status when 'available' then 20 + (x.k * 7) % 30 when 'low' then 2 + x.k % 3 else 0 end,
       now() - make_interval(hours => (case when p.area = 'Alexandria' and m.id % 4 = 0 then 60 else 3 + (p.rn * 11 + m.id * 5) % 40 end)::int)
  from (select *, row_number() over (order by created_at, name) - 1 as rn from public.pharmacies where status = 'approved') p
 cross join public.medicines m
 cross join lateral (select (p.rn * 7 + m.id * 3) % 10 as k) kk
 cross join lateral (select kk.k,
        case when m.trade_name in ('Augmentin', 'Mixtard 30', 'Eltroxin') then 'out'
             when m.trade_name = 'Hibiotic' and p.area = 'El Alamein' then 'available'
             when kk.k < 5 then 'available' when kk.k < 7 then 'low' else 'out' end as status) x;

-- sample past searches near New Alamein (Analyze Local Demand) and last month (Shortage Report)
insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found, created_at)
select u.id, m.id, v.q, 'New Alamein', 30.83 + ((g * 13) % 9 - 4) * 0.002, 28.95 + ((g * 7) % 9 - 4) * 0.002,
       v.q in ('Lantus', 'Concor'), now() - make_interval(hours => 5 + (g * 29) % 140)
  from (values ('Augmentin', 14), ('Mixtard 30', 11), ('Eltroxin', 9), ('Lantus', 4), ('Concor', 3)) v(q, n)
 cross join lateral generate_series(1, v.n) g
  join public.users u on u.phone = case when g % 2 = 0 then '01000000001' else '01000000008' end
  left join public.medicines m on m.trade_name = v.q;

insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found, created_at)
select u.id, m.id, v.q, v.area, v.lat, v.lng, false, date_trunc('month', now()) - interval '1 month' + make_interval(days => g % 27, hours => g % 20)
  from (values ('Augmentin', 22, 'New Alamein', 30.83, 28.95), ('Mixtard 30', 17, 'New Alamein', 30.83, 28.95),
               ('Eltroxin', 12, 'Alexandria', 31.21, 29.94), ('Augmentin', 9, 'Alexandria', 31.21, 29.94),
               ('Ventolin', 5, 'El Alamein', 30.84, 28.99)) v(q, n, area, lat, lng)
 cross join lateral generate_series(1, v.n) g
  join public.users u on u.phone = case when g % 2 = 0 then '01000000001' else '01000000008' end
  left join public.medicines m on m.trade_name = v.q;

insert into public.wrong_stock_reports (patient_id, pharmacy_id, medicine_id, note)
select u.id, p.id, m.id, 'The app said Available but the pharmacy told me it is out of stock.'
  from public.users u, public.pharmacies p, public.medicines m
 where u.phone = '01000000008' and p.name = 'Al Amal Pharmacy' and m.trade_name = 'Nexium';
