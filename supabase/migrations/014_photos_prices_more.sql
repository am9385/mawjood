-- 014: prices checked again on 16 Dec 2026 (dwaprices.com, compared with chefaa.com where found), real photos of the packs,
-- products that are not sold in Egypt removed or replaced by the Egyptian product, and 41 more medicines.
alter table public.medicines add column if not exists price_checked date;
alter table public.medicines add column if not exists on_market boolean not null default true;

update public.medicines set trade_name = 'Tareg', name_ar = 'تارج' where trade_name = 'Diovan' and strength = '160 mg' and form = 'Tablets';
update public.medicines set trade_name = 'Co-Tareg', name_ar = 'كو تارج' where trade_name = 'Co-Diovan' and strength = '160/12.5 mg' and form = 'Tablets';
update public.medicines m set price = v.p, price_pack = v.pk, price_year = v.y, price_source = v.src, images = v.im::jsonb, price_checked = date '2026-12-16'
 from (values
  ('Panadol','500 mg','Tablets',46,'24 f.c. tabs (Panadol Advance)',null,'https://www.dwaprices.com/med.php?id=9560','["https://www.dwaprices.com/upload/1634163416.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/panadol-advance-24-tablet-01757585228.png"]'),
  ('Abimol','500 mg','Tablets',24,'20 tabs',null,'https://www.dwaprices.com/med.php?id=25','["https://dwaprices.com/upload/1634679248.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/1621861754abimol-analgesic-antipyretic-500mg-20-tab-chefaapng"]'),
  ('Cetal','500 mg','Tablets',24,'20 tabs','2024-07-19','https://www.dwaprices.com/med.php?id=16188','["https://dwaprices.com/upload/1785216518.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/cetal-tablets-500gm-01673528150.png"]'),
  ('Brufen','400 mg','Tablets',78,'30 tabs',null,'https://www.dwaprices.com/med.php?id=1767','["https://dwaprices.com/upload/1778005186.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/brufen-400mg-30-tablets-x0m6-01721234522.png"]'),
  ('Cataflam','50 mg','Tablets',86,'20 sugar-coated tabs','2024-07-17','https://www.dwaprices.com/med.php?id=2151','["https://www.dwaprices.com/upload/1778522661.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/cataflam-50-mg-tab-01723552610.png"]'),
  ('Augmentin','1 g','Tablets',210,'14 f.c. tabs','2024-12-02','https://www.dwaprices.com/med.php?id=1126','["https://www.dwaprices.com/upload/1777041567.png"]'),
  ('Hibiotic','1 g','Tablets',173,'16 tabs','2024-06-12','https://www.dwaprices.com/med.php?id=6093','["https://www.dwaprices.com/upload/1782495838.png"]'),
  ('Megamox','1 g','Tablets',178,'14 f.c. tabs','2024-07-04','https://www.dwaprices.com/med.php?id=22476','["https://www.dwaprices.com/upload/1717850590.jpg"]'),
  ('Eltroxin','50 mcg','Tablets',78,'100 tabs',null,'https://www.dwaprices.com/med.php?id=4100','["https://www.dwaprices.com/upload/1686234644.jpg"]'),
  ('Euthyrox','50 mcg','Tablets',52.5,'50 tabs',null,'https://www.dwaprices.com/med.php?id=4492','["https://www.dwaprices.com/upload/1735769856.jpg"]'),
  ('Concor','5 mg','Tablets',72,'30 f.c. tabs',null,'https://www.dwaprices.com/med.php?id=2975','["https://dwaprices.com/upload/1779118988.png"]'),
  ('Bisocard','5 mg','Tablets',63,'30 f.c. tabs',null,'https://www.dwaprices.com/med.php?id=1598','["https://www.dwaprices.com/upload/1777644241.png"]'),
  ('Cidophage','850 mg','Tablets',48,'30 f.c. tabs','2024-11-30','https://www.dwaprices.com/med.php?id=2578','["https://www.dwaprices.com/upload/1636723105.jpg"]'),
  ('Mixtard 30','100 IU/ml','Vial',130,'1 vial 10 ml','2024-11-07','https://www.dwaprices.com/med.php?id=22860','["https://www.dwaprices.com/upload/1783030887.png"]'),
  ('Insulatard','100 IU/ml','Vial',130,'1 vial 10 ml',null,'https://www.dwaprices.com/med.php?id=20861','["https://www.dwaprices.com/upload/1780759581.png"]'),
  ('Lantus','100 IU/ml','Pen',1461,'5 SoloStar pens',null,'https://www.dwaprices.com/med.php?id=7101','["https://www.dwaprices.com/upload/1784481150.png"]'),
  ('Nexium','40 mg','Tablets',244,'14 f.c. tabs','2023-08-02','https://www.dwaprices.com/med.php?id=23552','["https://www.dwaprices.com/upload/1778179821.png"]'),
  ('Esmatac','40 mg','Tablets',72,'14 d.r. caps',null,'https://www.dwaprices.com/med.php?id=4395','["https://www.dwaprices.com/upload/1780936249.png"]'),
  ('Antinal','200 mg','Capsules',52,'24 caps','2024-12-03','https://www.dwaprices.com/med.php?id=799','["https://www.dwaprices.com/upload/1675634120.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/antinal-tablet-01668934670.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/antinal-tablet-11668934670.png"]'),
  ('Ventolin','100 mcg','Inhaler',109,'1 inhaler (Evohaler)',null,'https://www.dwaprices.com/med.php?id=12201','["https://www.dwaprices.com/upload/1738966619.jpg"]'),
  ('Butalin','100 mcg','Inhaler',12,'1 inhaler (200 doses)',null,'https://dwaprices.com/med.php?id=1812','["https://dwaprices.com/upload/1778006995.png"]'),
  ('Zyrtec','10 mg','Tablets',100,'20 tabs','2024-11-08','https://www.dwaprices.com/med.php?id=12961','["https://www.dwaprices.com/upload/1788342868.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/zyrtec-10-mg-20-tab-1642424493.png"]'),
  ('Allear','5 mg','Tablets',78,'20 f.c. tabs',null,'https://dwaprices.com/med.php?id=375','["https://dwaprices.com/upload/1776103023.png"]'),
  ('Lipitor','20 mg','Tablets',348,'28 tabs','2024-12-25','https://www.dwaprices.com/med.php?id=21889','["https://dwaprices.com/upload/1739485879.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/lipitor-20mg-28tab-jyg2-01731834601.png"]'),
  ('Ator','20 mg','Tablets',79,'10 f.c. tabs',null,'https://www.dwaprices.com/med.php?id=1089','["https://dwaprices.com/upload/1736410588.jpg"]'),
  ('Plavix','75 mg','Tablets',311,'28 f.c. tabs','2024-07-03','https://www.dwaprices.com/med.php?id=24998','["https://www.dwaprices.com/upload/1634299926.jpg"]'),
  ('Clopex','75 mg','Tablets',150,'30 f.c. tabs','2024-06-29','https://www.dwaprices.com/med.php?id=2791','["https://dwaprices.com/upload/1675511934.jpg"]'),
  ('Depakine Chrono','500 mg','Tablets',144,'30 prolonged-release f.c. tabs',null,'https://www.dwaprices.com/med.php?id=3416','["https://dwaprices.com/upload/1780057501.png"]'),
  ('Tegretol','200 mg','Tablets',89,'30 tabs',null,'https://www.dwaprices.com/med.php?id=11234','["https://dwaprices.com/upload/1776787726.png"]'),
  ('Panadol Extra','500/65 mg','Tablets',58,'24 f.c. tabs',null,'https://www.dwaprices.com/med.php?id=24480','["https://dwaprices.com/upload/1784893713.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/panadol-extra-tab-01762260859.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/panadol-extra-tab-11762259571.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/panadol-extra-tab-21762260860.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/panadol-extra-tab-01762259571.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/panadol-extra-tab-41762260860.png"]'),
  ('Adol','500 mg','Tablets',32,'24 caplets',null,'https://www.dwaprices.com/med.php?id=168','["https://dwaprices.com/upload/1775855279.png"]'),
  ('Cetal','250 mg/5 ml','Suspension',31,'60 ml suspension','2024-06-11','https://dwaprices.com/med.php?id=2437','["https://dwaprices.com/upload/1778852617.png"]'),
  ('Brufen','600 mg','Tablets',99,'30 tabs',null,'https://www.dwaprices.com/med.php?id=15545','["https://www.dwaprices.com/upload/1719697682.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/brufen-600-mg-30-tabs-qycp-01670874549.png"]'),
  ('Brufen','100 mg/5 ml','Syrup',44,'150 ml',null,'https://www.dwaprices.com/med.php?id=1764','["https://www.dwaprices.com/upload/1778005083.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/brufen-100-mg-5-ml-syrup-igrk-01721234428.png"]'),
  ('Novalgin','500 mg','Tablets',20,'10 f.c. tabs (oblong)',null,'https://www.dwaprices.com/med.php?id=9042','["https://www.dwaprices.com/upload/1785342736.png"]'),
  ('Ponstan Forte','500 mg','Tablets',14,'20 f.c. tabs',null,'https://www.dwaprices.com/med.php?id=25065','["https://www.dwaprices.com/upload/1785442507.png"]'),
  ('Voltaren','75 mg/3 ml','Ampoule',51,'3 ampoules','2024-07-09','https://www.dwaprices.com/med.php?id=29574','["https://www.dwaprices.com/upload/1790364241.png"]'),
  ('Voltaren Emulgel','1%','Gel',68,'50 g tube','2024-07-22','https://dwaprices.com/med.php?id=12555','["https://dwaprices.com/upload/1777493554.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/voltaren-emulgel-for-muscle-back-pain-relief-1-50gm-iuj4-01664278107.png"]'),
  ('Ketolac','10 mg','Tablets',38,'20 tabs','2024-08-22','https://dwaprices.com/med.php?id=6885','["https://dwaprices.com/upload/1784406427.png"]'),
  ('Celebrex','200 mg','Capsules',132,'10 caps','2024-12-11','https://dwaprices.com/med.php?id=16087','["https://dwaprices.com/upload/1782233749.png"]'),
  ('Arcoxia','90 mg','Tablets',239,'14 f.c. tabs','2024-07-22','https://www.dwaprices.com/med.php?id=14369','["https://www.dwaprices.com/upload/1778974235.png"]'),
  ('Mobic','15 mg','Tablets',142,'30 tabs',null,'https://www.dwaprices.com/med.php?id=22864','["https://dwaprices.com/upload/1738835738.jpg"]'),
  ('Augmentin','625 mg','Tablets',117,'10 f.c. tabs',null,'https://www.dwaprices.com/med.php?id=14631','["https://dwaprices.com/upload/1779314586.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/augmentin-antibiotic-625mg-10tab-x5fp-1641397436.png"]'),
  ('Augmentin','457 mg/5 ml','Suspension',137,'70 ml suspension','2024-08-14','https://www.dwaprices.com/med.php?id=1133','["https://dwaprices.com/upload/1777041778.png"]'),
  ('Curam','1 g','Tablets',180,'12 f.c. tabs','2024-11-30','https://www.dwaprices.com/med.php?id=16941','["https://dwaprices.com/upload/1783343576.png"]'),
  ('Amoxil','500 mg','Capsules',9,'12 caps','2023-05-06','https://dwaprices.com/med.php?id=642','["https://dwaprices.com/upload/1737676919.jpg"]'),
  ('Flumox','500 mg','Capsules',71,'16 capsules','2024-06-13','https://dwaprices.com/med.php?id=5014','["https://dwaprices.com/upload/1675339589.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/flumox-bacterial-infection-500mg-16caps-tnfu-01722762804.png"]'),
  ('Zithromax','500 mg','Tablets',160,'3 film-coated tablets','2024-07-16','https://www.dwaprices.com/med.php?id=29980','["https://dwaprices.com/upload/1738883849.jpg"]'),
  ('Xithrone','500 mg','Tablets',63,'3 film-coated tablets','2024-07-28','https://www.dwaprices.com/med.php?id=12704','["https://dwaprices.com/upload/1777567041.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/xithrone-antibiotic-500mg-3tab-wtks-1641396592.png"]'),
  ('Klacid','500 mg','Tablets',257,'14 film-coated tablets','2024-07-17','https://www.dwaprices.com/med.php?id=6954','["https://dwaprices.com/upload/1784408052.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/klacid-antibiotic-500mg-14tab-agxo-01736772442.png"]'),
  ('Ciprobay','500 mg','Tablets',69,'10 film-coated tablets','2022-07-10','https://dwaprices.com/med.php?id=16367','["https://dwaprices.com/upload/1782515159.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/ciprobay-500mg-10tab-nwmj-01683491471.png"]'),
  ('Tavanic','500 mg','Tablets',192,'5 tablets','2024-10-22','https://dwaprices.com/med.php?id=11204','["https://dwaprices.com/upload/1633901980.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/tavanic-antibiotic-500mg-5tab-tmxu-01724844848.png"]'),
  ('Levoxin','500 mg','Tablets',76,'5 film-coated tablets','2022-12-06','https://dwaprices.com/med.php?id=7275','["https://dwaprices.com/upload/1784568255.png"]'),
  ('Suprax','400 mg','Capsules',159,'5 capsules','2024-06-24','https://dwaprices.com/med.php?id=11065','["https://dwaprices.com/upload/1675338379.jpg"]'),
  ('Zinnat','500 mg','Tablets',45,'10 tablets','2022-12-15','https://dwaprices.com/med.php?id=12874','["https://dwaprices.com/upload/1777765204.png"]'),
  ('Rocephin','1 g','Vial',46,'1 IV vial','2023-01-24','https://dwaprices.com/med.php?id=9939','["https://dwaprices.com/upload/1785781402.png"]'),
  ('Flagyl','500 mg','Tablets',34,'20 tablets','2023-09-26','https://www.dwaprices.com/med.php?id=4906','["https://dwaprices.com/upload/1781542295.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/flagyl-500-tablet-01721656290.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/flagyl-500-tablet-11665653340.png"]'),
  ('Doxymycin','100 mg','Capsules',30,'10 capsules','2024-12-08','https://www.dwaprices.com/med.php?id=3879','["https://dwaprices.com/upload/1780247078.png"]'),
  ('Diflucan','150 mg','Capsules',111,'1 capsule','2024-09-09','https://dwaprices.com/med.php?id=3663','["https://dwaprices.com/upload/1732791064.jpg"]'),
  ('Daktarin','2%','Oral gel',53.5,'40 g oral gel','2023-10-28','https://www.dwaprices.com/med.php?id=3289','["https://dwaprices.com/upload/1779479835.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/daktarin-2-gm-oral-gel-01720439638.png"]'),
  ('Lamisil','1%','Cream',15.6,'15 g cream','2022-12-06','https://dwaprices.com/med.php?id=7081','["https://dwaprices.com/upload/1784480721.png"]'),
  ('Canesten','1%','Cream',29,'20 g cream','2024-12-07','https://dwaprices.com/med.php?id=15776','["https://dwaprices.com/upload/1739096521.jpg"]'),
  ('Zovirax','5%','Cream',27,'10 g cream',null,'https://chefaa.com/eg-ar/nowProduct/zovirax-5-topical-cream-10gm-qzrz','["https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/zovirax-5-topical-cream-10gm-u4mv-01673817086.png"]'),
  ('Zovirax','400 mg','Tablets',49,'10 tablets',null,'https://www.dwaprices.com/med.php?id=30034','["https://dwaprices.com/upload/1790183191.png"]'),
  ('Tamiflu','75 mg','Capsules',345,'10 capsules','2025-05-23','https://www.dwaprices.com/med.php?id=27873','["https://dwaprices.com/upload/1766346541.png"]'),
  ('Vermin','100 mg','Tablets',8,'6 tablets','2025-01-01','https://dwaprices.com/med.php?id=12231','["https://dwaprices.com/upload/1777416267.png"]'),
  ('Alzental','200 mg','Tablets',33,'6 film-coated tablets',null,'https://dwaprices.com/med.php?id=13872','["https://dwaprices.com/upload/1778446923.png"]'),
  ('Glucophage','500 mg','Tablets',60,'50 film-coated tablets','2024-10-29','https://dwaprices.com/med.php?id=5607','["https://dwaprices.com/upload/1781899940.png"]'),
  ('Glucophage','1000 mg','Tablets',54,'30 film-coated tablets','2024-10-15','https://dwaprices.com/med.php?id=5608','["https://dwaprices.com/upload/879518281.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/glucophage-1000mg-30tab-juye-01668530683.png"]'),
  ('Amaryl','2 mg','Tablets',78,'30 tablets',null,'https://www.dwaprices.com/med.php?id=490','["https://dwaprices.com/upload/1776114625.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/amaryl-lower-blood-sugar-2mg-30tab-ecvk-01666712752.png"]'),
  ('Amaryl','4 mg','Tablets',108,'30 tablets',null,'https://dwaprices.com/med.php?id=492','["https://dwaprices.com/upload/1776114814.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/amaryl-lower-blood-sugar-4mg-30tab-7r7j-01666711170.png"]'),
  ('Diamicron MR','60 mg','Tablets',156,'30 scored tablets',null,'https://www.dwaprices.com/med.php?id=17564','["https://dwaprices.com/upload/1784134638.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/diamicron-mr-type2-diabetes-60mg-30tab-bp0i-01720713590.png"]'),
  ('Januvia','100 mg','Tablets',510,'28 film-coated tablets',null,'https://dwaprices.com/med.php?id=6706','["https://dwaprices.com/upload/1784310822.png"]'),
  ('Janumet','50/1000 mg','Tablets',674,'56 film-coated tablets',null,'https://www.dwaprices.com/med.php?id=6703','["https://dwaprices.com/upload/1784310713.png"]'),
  ('Galvus','50 mg','Tablets',222,'28 tablets','2024-11-28','https://www.dwaprices.com/med.php?id=5299','["https://dwaprices.com/upload/1781724051.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/galvus-50mg-28tab-v2bm-01722523258.png"]'),
  ('Galvus Met','50/1000 mg','Tablets',315,'30 film-coated tablets','2024-10-09','https://dwaprices.com/med.php?id=19546','["https://dwaprices.com/upload/1675343003.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/galvus-met-50mg1000mg-30tab-j8u9-01722773196.png"]'),
  ('Jardiance','10 mg','Tablets',626,'30 film-coated tablets','2024-06-17','https://www.dwaprices.com/med.php?id=21143','["https://www.dwaprices.com/upload/1781394572.png"]'),
  ('Forxiga','10 mg','Tablets',602,'28 tablets',null,'https://www.dwaprices.com/med.php?id=19361','["https://dwaprices.com/upload/1735976653.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/forxiga-for-the-treatment-of-type-2diabetes-10g-28tab-u9ri-01666626590.png"]'),
  ('NovoRapid','100 IU/ml','Pen',1260,'5 FlexPens (3 ml each)','2024-08-16','https://dwaprices.com/med.php?id=23814','["https://dwaprices.com/upload/1675337989.jpg"]'),
  ('Actrapid','100 IU/ml','Vial',130,'1 vial 10 ml','2025-10-13','https://dwaprices.com/med.php?id=13444','["https://dwaprices.com/upload/1778159315.png"]'),
  ('Concor','10 mg','Tablets',99,'30 film-coated tablets','2024-07-07','https://dwaprices.com/med.php?id=2973','["https://dwaprices.com/upload/1719677207.jpg"]'),
  ('Tenormin','50 mg','Tablets',42,'28 film-coated tablets','2025-11-13','https://www.dwaprices.com/med.php?id=11270','["https://dwaprices.com/upload/1776808026.png"]'),
  ('Inderal','40 mg','Tablets',100,'50 tablets',null,'https://www.dwaprices.com/med.php?id=6445','["https://dwaprices.com/upload/1784293831.png"]'),
  ('Dilatrend','25 mg','Tablets',90,'30 tablets',null,'https://www.dwaprices.com/med.php?id=17659','["https://dwaprices.com/upload/1784145733.png"]'),
  ('Capoten','25 mg','Tablets',32,'20 tablets','2024-10-23','https://www.dwaprices.com/med.php?id=2009','["https://dwaprices.com/upload/1778250567.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/capoten-high-blood-pressure-25mg-20tab-xeaz-01665399191.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/capoten-high-blood-pressure-25mg-20tab-xeaz-11665399191.png"]'),
  ('Tritace','5 mg','Tablets',76,'14 tablets','2024-10-28','https://dwaprices.com/med.php?id=11701','["https://dwaprices.com/upload/1738794383.jpg"]'),
  ('Zestril','10 mg','Tablets',43,'10 tablets','2024-10-31','https://www.dwaprices.com/med.php?id=29893','["https://dwaprices.com/upload/1790405827.png"]'),
  ('Coversyl','5 mg','Tablets',79,'30 film-coated tablets','2024-11-26','https://dwaprices.com/med.php?id=3125','["https://dwaprices.com/upload/1779273616.png"]'),
  ('Cozaar','50 mg','Tablets',74.5,'14 tablets','2024-10-07','https://www.dwaprices.com/med.php?id=3134','["https://dwaprices.com/upload/1779273923.png"]'),
  ('Diovan','80 mg','Capsules',86,'28 capsules','2023-05-19','https://dwaprices.com/med.php?id=3718','["https://dwaprices.com/upload/1780158388.png"]'),
  ('Tareg','160 mg','Tablets',320,'28 f.c. tablets','2024-08-05','https://dwaprices.com/med.php?id=11177','["https://dwaprices.com/upload/1776706200.png"]'),
  ('Co-Tareg','160/12.5 mg','Tablets',300,'28 f.c. tablets',null,'https://dwaprices.com/med.php?id=3090','["https://dwaprices.com/upload/1779207354.png"]'),
  ('Exforge','5/160 mg','Tablets',218,'14 f.c. tablets',null,'https://dwaprices.com/med.php?id=4538','["https://dwaprices.com/upload/1737154557.jpg"]'),
  ('Norvasc','5 mg','Tablets',162,'30 tablets',null,'https://dwaprices.com/med.php?id=9017','["https://dwaprices.com/upload/1785342220.png"]'),
  ('Micardis','40 mg','Tablets',150,'28 tablets','2024-01-06','https://dwaprices.com/med.php?id=22693','["https://dwaprices.com/upload/1782857068.png"]'),
  ('Lasix','40 mg','Tablets',30,'24 tablets','2024-11-11','https://dwaprices.com/med.php?id=7134','["https://dwaprices.com/upload/1784482406.png"]'),
  ('Aldactone','25 mg','Tablets',18,'20 tablets','2026-04-30','https://dwaprices.com/med.php?id=268','["https://dwaprices.com/upload/1775930871.png"]'),
  ('Lanoxin','0.25 mg','Tablets',119,'100 tablets','2024-10-14','https://dwaprices.com/med.php?id=7094','["https://dwaprices.com/upload/1675512211.jpg"]'),
  ('Aspocid','75 mg','Tablets',22,'20 tablets','2024-12-08','https://dwaprices.com/med.php?id=1028','["https://dwaprices.com/upload/1738962518.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/aspocid-75-mg-01676207168.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/aspocid-75-mg-11676207168.png"]'),
  ('Aspirin Protect','100 mg','Tablets',78,'30 gastro-resistant tablets',null,'https://dwaprices.com/med.php?id=1025','["https://dwaprices.com/upload/1777035515.png"]'),
  ('Marevan','5 mg','Tablets',33.5,'100 tablets',null,'https://dwaprices.com/med.php?id=33150','["https://dwaprices.com/upload/1776417126.png"]'),
  ('Xarelto','20 mg','Tablets',589,'14 f.c. tablets',null,'https://dwaprices.com/med.php?id=27996','["https://dwaprices.com/upload/1786817329.png"]'),
  ('Eliquis','5 mg','Tablets',532,'20 f.c. tablets','2024-11-09','https://dwaprices.com/med.php?id=18182','["https://dwaprices.com/upload/1732997744.jpg"]'),
  ('Pradaxa','110 mg','Capsules',560,'30 capsules',null,'https://dwaprices.com/med.php?id=25117','["https://dwaprices.com/upload/1785450391.png"]'),
  ('Clexane','40 mg/0.4 ml','Syringe',311,'2 prefilled syringes',null,'https://dwaprices.com/med.php?id=16505','["https://dwaprices.com/upload/1782523273.png"]'),
  ('Daflon','500 mg','Tablets',236,'30 f.c. tablets','2025-06-18','https://dwaprices.com/med.php?id=17055','["https://dwaprices.com/upload/1637615357.jpg"]'),
  ('Lipitor','40 mg','Tablets',226,'14 tablets','2025-06-11','https://dwaprices.com/med.php?id=21891','["https://dwaprices.com/upload/1781971979.png"]'),
  ('Crestor','10 mg','Tablets',368,'28 f.c. tablets','2024-07-27','https://dwaprices.com/med.php?id=3151','["https://dwaprices.com/upload/1779274302.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/crestor-10mg-28tab-cynn-01706540425.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/crestor-10mg-28tab-cynn-11706540426.png"]'),
  ('Crestor','20 mg','Tablets',300,'14 f.c. tablets',null,'https://dwaprices.com/med.php?id=3153','["https://dwaprices.com/upload/1779274381.png"]'),
  ('Zocor','20 mg','Tablets',40,'7 tablets',null,'https://dwaprices.com/med.php?id=29986','["https://dwaprices.com/upload/1790407209.png"]'),
  ('Lipanthyl','145 mg','Tablets',174,'20 f.c. tablets','2024-09-05','https://dwaprices.com/med.php?id=30829','["https://dwaprices.com/upload/1780054923.png"]'),
  ('Nexium','20 mg','Tablets',332,'28 f.c. tablets',null,'https://dwaprices.com/med.php?id=8810','["https://dwaprices.com/upload/1785180030.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/1631436759nexium-for-indigestion-20mg-28-tabsjpg"]'),
  ('Controloc','40 mg','Tablets',188,'14 gastro-resistant tablets','2026-07-05','https://www.dwaprices.com/med.php?id=16765','["https://dwaprices.com/upload/1734343298.jpg"]'),
  ('Gastrazole','20 mg','Capsules',42.4,'14 capsules',null,'https://dwaprices.com/med.php?id=5351','["https://dwaprices.com/upload/1781801725.png"]'),
  ('Risek','20 mg','Capsules',57,'14 capsules','2024-11-12','https://dwaprices.com/med.php?id=26168','["https://dwaprices.com/upload/1784752692.png"]'),
  ('Motilium','10 mg','Tablets',100,'40 f.c. tablets','2024-06-28','https://dwaprices.com/med.php?id=23002','["https://dwaprices.com/upload/1636464213.jpg"]'),
  ('Motilium','1 mg/ml','Suspension',15.75,'100 ml bottle',null,'https://dwaprices.com/med.php?id=8346','["https://dwaprices.com/upload/1784922144.png"]'),
  ('Primperan','10 mg','Tablets',10.5,'10 scored tablets','2024-03-12','https://dwaprices.com/med.php?id=25257','["https://dwaprices.com/upload/1737240199.jpg"]'),
  ('Buscopan','10 mg','Tablets',56,'20 sugar-coated tablets','2025-05-30','https://dwaprices.com/med.php?id=15571','["https://dwaprices.com/upload/1634903633.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/buscopan-10mg-20-tab-01742215095.png"]'),
  ('Duspatalin','135 mg','Tablets',56,'50 tablets','2023-07-01','https://dwaprices.com/med.php?id=3924','["https://dwaprices.com/upload/1636059255.jpg"]'),
  ('Colospasmin','135 mg','Tablets',51,'20 sugar-coated tablets','2024-09-18','https://dwaprices.com/med.php?id=2927','["https://dwaprices.com/upload/1779115740.png"]'),
  ('Dulcolax','5 mg','Tablets',3,'20 sugar-coated tablets','2022-05-20','https://dwaprices.com/med.php?id=17952','["https://dwaprices.com/upload/1784637924.png"]'),
  ('Duphalac','667 mg/ml','Syrup',143,'200 ml bottle','2025-07-17','https://dwaprices.com/med.php?id=17962','["https://dwaprices.com/upload/1675337429.jpg"]'),
  ('Smecta','3 g','Sachet',11,'10 sachets','2023-04-23','https://dwaprices.com/med.php?id=27101','["https://dwaprices.com/upload/1785700458.png"]'),
  ('Claritine','10 mg','Tablets',110,'20 tablets',null,'https://dwaprices.com/med.php?id=2702','["https://dwaprices.com/upload/1666989528.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/claritine-10-mg-20-tab-01675243510.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/claritine-10-mg-20-tab-11675243510.png"]'),
  ('Aerius','5 mg','Tablets',118,'20 f.c. tablets','2024-09-27','https://dwaprices.com/med.php?id=13559','["https://dwaprices.com/upload/1675595652.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/aerius-5mg-30-tab-01744709703.png"]'),
  ('Telfast','120 mg','Tablets',116,'20 f.c. tablets','2025-05-07','https://dwaprices.com/med.php?id=11247','["https://dwaprices.com/upload/1636736527.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/telfast-antihistamine-allergy-tablets-120-mg-20-tablets-01742218104.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/telfast-antihistamine-allergy-tablets-120-mg-20-tablets-11742218104.png"]'),
  ('Telfast','180 mg','Tablets',160,'20 f.c. tablets','2025-05-07','https://dwaprices.com/med.php?id=11248','["https://dwaprices.com/upload/1636736602.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/telfast-antihistamine-allergy-tablets-180-mg-20-tablets-01742218244.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/telfast-antihistamine-allergy-tablets-180-mg-20-tablets-11742218245.png"]'),
  ('Xaltec','5 mg','Tablets',40,'10 tablets','2025-08-05','https://www.dwaprices.com/med.php?id=12655','["https://dwaprices.com/upload/1777502320.png"]'),
  ('Ventolin','2 mg/5 ml','Syrup',24,'125 ml bottle','2024-12-17','https://dwaprices.com/med.php?id=12203','["https://dwaprices.com/upload/1777407663.png"]'),
  ('Symbicort','160/4.5 mcg','Inhaler',262,'Turbuhaler 60 doses',null,'https://dwaprices.com/med.php?id=27800','["https://dwaprices.com/upload/1675607628.jpg"]'),
  ('Seretide','250/50 mcg','Inhaler',335,'Diskus 60 doses',null,'https://dwaprices.com/med.php?id=26827','["https://dwaprices.com/upload/1785428629.png"]'),
  ('Pulmicort','0.5 mg/2 ml','Nebuliser',564,'20 nebuliser vials','2024-09-19','https://dwaprices.com/med.php?id=25479','["https://dwaprices.com/upload/1785792555.png"]'),
  ('Singulair','10 mg','Tablets',192,'14 f.c. tablets','2024-06-13','https://dwaprices.com/med.php?id=10513','["https://dwaprices.com/upload/1785928252.png"]'),
  ('Mucosolvan','30 mg','Tablets',14,'20 tablets',null,'https://dwaprices.com/med.php?id=23084','["https://dwaprices.com/upload/1783199125.png"]'),
  ('Fluimucil','600 mg','Effervescent',135,'10 effervescent tablets','2024-06-18','https://dwaprices.com/med.php?id=19212','["https://dwaprices.com/upload/1779045479.png"]'),
  ('Otrivin','0.1%','Nasal spray',32,'10 ml spray (adult)','2024-11-27','https://dwaprices.com/med.php?id=9462','["https://dwaprices.com/upload/1785692283.png"]'),
  ('Avamys','27.5 mcg','Nasal spray',160,'120 doses spray',null,'https://dwaprices.com/med.php?id=1144','["https://dwaprices.com/upload/1777042622.png"]'),
  ('Eltroxin','100 mcg','Tablets',115,'100 tablets','2024-07-16','https://dwaprices.com/med.php?id=4098','["https://dwaprices.com/upload/1780330090.png"]'),
  ('Euthyrox','100 mcg','Tablets',158,'100 tablets',null,'https://dwaprices.com/med.php?id=4488','["https://dwaprices.com/upload/1781268846.png"]'),
  ('Lamictal','50 mg','Tablets',141,'30 tablets',null,'https://www.dwaprices.com/med.php?id=7075','["https://dwaprices.com/upload/1784480541.png"]'),
  ('Keppra','500 mg','Tablets',465,'30 film-coated tablets','2024-08-27','https://dwaprices.com/med.php?id=6851','["https://dwaprices.com/upload/1784405277.png"]'),
  ('Neurontin','300 mg','Capsules',108,'20 capsules','2024-11-30','https://dwaprices.com/med.php?id=23469','["https://dwaprices.com/upload/1738792412.jpg"]'),
  ('Lyrica','75 mg','Capsules',232,'20 capsules','2024-11-06','https://dwaprices.com/med.php?id=22150','["https://dwaprices.com/upload/1782479823.png"]'),
  ('Sinemet','25/250 mg','Tablets',122,'20 tablets','2024-08-17','https://dwaprices.com/med.php?id=10508','["https://dwaprices.com/upload/1785928200.png"]'),
  ('Cipralex','10 mg','Tablets',392,'28 film-coated tablets','2024-07-22','https://www.dwaprices.com/med.php?id=16358','[]'),
  ('Lustral','50 mg','Tablets',68,'10 film-coated tablets',null,'https://www.dwaprices.com/med.php?id=30857','["https://dwaprices.com/upload/1779592641.png"]'),
  ('Prozac','20 mg','Capsules',118,'14 capsules',null,'https://dwaprices.com/med.php?id=25454','["https://dwaprices.com/upload/1735465090.jpg"]'),
  ('Cymbalta','60 mg','Capsules',544,'28 capsules','2024-11-06','https://dwaprices.com/med.php?id=3229','["https://dwaprices.com/upload/1779477847.png"]'),
  ('Seroquel','25 mg','Tablets',44.5,'10 tablets',null,'https://www.dwaprices.com/med.php?id=10363','["https://dwaprices.com/upload/1785926286.png"]'),
  ('Risperdal','2 mg','Tablets',190,'20 film-coated tablets',null,'https://www.dwaprices.com/med.php?id=9899','["https://dwaprices.com/upload/1785780823.png"]'),
  ('Milga','40/40 mg','Tablets',108,'40 tablets','2024-05-28','https://www.dwaprices.com/med.php?id=8176','["https://dwaprices.com/upload/1784916495.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/milga-40-tablets-01719587613.png"]'),
  ('Vidrop','2800 IU/ml','Drops',26,'15 ml oral drops','2024-06-25','https://www.dwaprices.com/med.php?id=12293','["https://www.dwaprices.com/upload/1733738971.jpg"]'),
  ('Devarol-S','200000 IU','Ampoule',34,'1 ampoule','2024-06-09','https://www.dwaprices.com/med.php?id=3528','["https://dwaprices.com/upload/1780063295.png"]'),
  ('Osteocare','400 mg calcium','Tablets',180,'30 tablets','2025-12-23','https://dwaprices.com/med.php?id=9427','["https://dwaprices.com/upload/1785691929.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/osteocare-30-tab-01720061476.png"]'),
  ('Feroglobin B12','30 capsules','Capsules',240,'30 capsules',null,'https://www.dwaprices.com/med.php?id=4811','["https://dwaprices.com/upload/1781461877.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/feroglobin-30-capsules-01731747149.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/feroglobin-30-capsules-11731747149.png"]'),
  ('C-Retard','500 mg','Capsules',40,'10 capsules',null,'https://dwaprices.com/med.php?id=3155','["https://dwaprices.com/upload/1779274493.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/c-retard-500-mg-10-caps-01674983436.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/c-retard-500-mg-10-caps-11674983436.png"]'),
  ('Fucidin','2%','Cream',56,'15 g tube','2024-11-26','https://dwaprices.com/med.php?id=5179','["https://dwaprices.com/upload/1781640803.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/fucidin-2-cream-15gm-hyfz-01668993913.png"]'),
  ('Fucicort','2%/0.1%','Cream',70,'20 g tube','2024-12-17','https://www.dwaprices.com/med.php?id=19440','["https://dwaprices.com/upload/1682374448.jpg"]'),
  ('Betadine','10%','Solution',85,'120 ml bottle',null,'https://www.dwaprices.com/med.php?id=15115','["https://www.dwaprices.com/upload/1780500070.png"]'),
  ('Mebo','0.25%','Ointment',190,'30 g tube',null,'https://dwaprices.com/med.php?id=7819','["https://dwaprices.com/upload/1738833237.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/1628668484mebo-exfoliation-ointment-30gm-chefaajpeg"]'),
  ('Bepanthen','5%','Ointment',195,'30 g tube','2025-11-25','https://www.dwaprices.com/med.php?id=15086','["https://dwaprices.com/upload/1780441024.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/bepanthen-ointment-01684919148.png"]'),
  ('Dermovate','0.05%','Cream',44,'25 g tube','2024-11-21','https://dwaprices.com/med.php?id=3502','["https://dwaprices.com/upload/1780062100.png"]'),
  ('Tobradex','0.3%/0.1%','Eye drops',76,'5 ml eye suspension',null,'https://www.dwaprices.com/med.php?id=28239','["https://www.dwaprices.com/upload/1787436376.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/tobradex-eye-drops-5-ml-hkew-01667399599.png"]'),
  ('Tobrex','0.3%','Eye drops',32.5,'5 ml','2024-07-30','https://dwaprices.com/med.php?id=11478','["https://dwaprices.com/upload/1777065943.png"]'),
  ('Systane Ultra','0.4%/0.3%','Eye drops',395,'10 ml',null,'https://www.dwaprices.com/med.php?id=27835','["https://dwaprices.com/upload/1786667723.png", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/systane-ultra-eye-drops-10-ml-01776768687.png"]'),
  ('Duphaston','10 mg','Tablets',462,'60 film-coated tablets','2026-06-02','https://www.dwaprices.com/med.php?id=3908','["https://www.dwaprices.com/upload/1780249229.png"]'),
  ('Utrocare','200 mg','Capsules',204,'30 soft gelatin capsules',null,'https://www.dwaprices.com/med.php?id=28892','["https://dwaprices.com/upload/1790412661.png"]'),
  ('Yasmin','3/0.03 mg','Tablets',205,'21 tablets',null,'https://dwaprices.com/med.php?id=12733','["https://dwaprices.com/upload/1731359463.jpg"]'),
  ('Clomid','50 mg','Tablets',43.25,'10 or 20 tablets (dwaprices page is inconsistent: English 20, Arabic 10)',null,'https://www.dwaprices.com/med.php?id=2786','["https://dwaprices.com/upload/1739049488.png"]'),
  ('Omnic','0.4 mg','Capsules',282,'30 modified-release capsules','2024-08-16','https://dwaprices.com/med.php?id=9228','["https://dwaprices.com/upload/1785348278.png"]'),
  ('Proscar','5 mg','Tablets',258,'28 film-coated tablets',null,'https://dwaprices.com/med.php?id=25372','["https://dwaprices.com/upload/1676472276.jpg"]'),
  ('Cialis','20 mg','Tablets',474,'4 film-coated tablets','2024-06-05','https://dwaprices.com/med.php?id=2542','["https://dwaprices.com/upload/1635433597.jpg", "https://cdn.chefaa.com/filters:format(webp)/public/uploads/products/cialis-20mg-4tablets-j4vd-01727781380.png"]'),
  ('Viagra','50 mg','Tablets',112,'4 film-coated tablets',null,'https://dwaprices.com/med.php?id=12268','["https://dwaprices.com/upload/1636042426.jpg"]'),
  ('Fosamax','70 mg','Tablets',62.75,'2 tablets (once weekly)',null,'https://www.dwaprices.com/med.php?id=5119','["https://dwaprices.com/upload/1781639403.png"]'),
  ('Zyloric','100 mg','Tablets',39,'30 tablets','2025-03-02','https://dwaprices.com/med.php?id=12949','["https://dwaprices.com/upload/1740902432.png"]'),
  ('One-Alpha','1 mcg','Capsules',200,'30 capsules','2024-07-30','https://dwaprices.com/med.php?id=9263','["https://dwaprices.com/upload/1785688289.png"]')
) v(t, s, f, p, pk, y, src, im) where m.trade_name = v.t and m.strength = v.s and m.form = v.f;
-- products that are not sold in Egypt are hidden (kept for old reservations and searches)
update public.medicines m set on_market = false from (values ('Glucophage','850 mg','Tablets'), ('Zinnat','125 mg/5 ml','Suspension'), ('Neurobion','100/200/0.2 mg','Tablets'), ('Elica','0.1%','Cream'), ('Differin','0.1%','Gel'), ('Otosporin','5 ml','Ear drops'), ('Neo-Mercazole','5 mg','Tablets'), ('Imodium','2 mg','Capsules')) v(t,s,f)
 where m.trade_name = v.t and m.strength = v.s and m.form = v.f;
insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only, category, name_ar, price, price_pack, price_year, price_source, images, price_checked)
select v.t, v.a, v.s, v.f, v.rx, v.c, v.ar, v.p, v.pk, v.y, v.src, v.im::jsonb, date '2026-12-16' from (values
  ('Doliprane','Paracetamol','1 g','Tablets',false,'Pain and fever','دوليبران',60.0,'20 tablets',null,'https://dwaprices.com/med.php?id=1412','["https://dwaprices.com/upload/1777483361.png"]'),
  ('Cetal Drops','Paracetamol','100 mg/ml','Drops',false,'Pain and fever','سيتال نقط للاطفال',23.0,'15 ml oral drops',null,'https://dwaprices.com/med.php?id=2435','["https://dwaprices.com/upload/1778852538.png"]'),
  ('Congestal','Paracetamol + Pseudoephedrine + Chlorpheniramine','Combination','Tablets',false,'Chest, cough and cold','كونجستال',50.0,'20 tablets',null,'https://dwaprices.com/med.php?id=2979','["https://dwaprices.com/upload/1779119445.png"]'),
  ('Comtrex Acute Head Cold','Paracetamol + Pseudoephedrine + Brompheniramine','Combination','Tablets',false,'Chest, cough and cold','كومتركس',62.0,'20 film-coated tablets','2023-05-29','https://dwaprices.com/med.php?id=2964','["https://dwaprices.com/upload/1634211164.jpg"]'),
  ('Bronchicum Elixir','Primula root extract + Thyme extract','100 ml','Syrup',false,'Chest, cough and cold','برونشيكم اليكسير شراب',99.0,'100 ml syrup',null,'https://dwaprices.com/med.php?id=1739','["https://dwaprices.com/upload/1777660021.png"]'),
  ('Congestal Syrup','Paracetamol + Pseudoephedrine + Chlorpheniramine + Dextromethorphan','120 ml','Syrup',false,'Chest, cough and cold','كونجستال شراب للأطفال',44.0,'120 ml syrup',null,'https://dwaprices.com/med.php?id=2978','["https://dwaprices.com/upload/1779119210.png"]'),
  ('Panadol Cold & Flu Day','Paracetamol + Phenylephrine + Caffeine','Combination','Tablets',false,'Chest, cough and cold','بانادول كولد اند فلو داي',76.0,'24 film-coated tablets',null,'https://dwaprices.com/med.php?id=9564','["https://dwaprices.com/upload/1785774917.png"]'),
  ('Xithrone Suspension','Azithromycin','200 mg/5 ml','Suspension',true,'Antibiotics','زيثرون',63.0,'15 ml suspension',null,'https://dwaprices.com/med.php?id=12701','["https://dwaprices.com/upload/1777566685.png"]'),
  ('Suprax Suspension','Cefixime','100 mg/5 ml','Suspension',true,'Antibiotics','سوبراكس',131.0,'60 ml suspension','2024-06-27','https://dwaprices.com/med.php?id=11062','["https://dwaprices.com/upload/1776031526.png"]'),
  ('Dalacin C','Clindamycin','300 mg','Capsules',true,'Antibiotics','دالاسين سي',114.0,'10 capsules',null,'https://dwaprices.com/med.php?id=3294','["https://dwaprices.com/upload/1779479966.png"]'),
  ('Hibiotic N Suspension','Amoxicillin + Clavulanic acid','457 mg/5 ml','Suspension',true,'Antibiotics','هاي بيوتك ان',80.0,'60 ml suspension',null,'https://dwaprices.com/med.php?id=6099','["https://dwaprices.com/upload/1782496120.png"]'),
  ('Gaviscon Advance','Sodium alginate + Potassium bicarbonate','150 ml','Suspension',false,'Stomach and digestion','جافيسكون ادفانس معلق',144.0,'150 ml oral suspension',null,'https://dwaprices.com/med.php?id=5390','["https://dwaprices.com/upload/1781803678.png"]'),
  ('Maalox Plus','Aluminium hydroxide + Magnesium hydroxide + Simethicone','180 ml','Suspension',false,'Stomach and digestion','مالوكس بلس معلق',76.0,'180 ml oral suspension (lemon)','2024-10-23','https://dwaprices.com/med.php?id=7649','["https://dwaprices.com/upload/1784750019.png"]'),
  ('Rennie','Calcium carbonate + Magnesium carbonate','24 tablets','Tablets',false,'Stomach and digestion','رينيي',56.0,'24 chewable tablets',null,'https://dwaprices.com/med.php?id=33499','["https://dwaprices.com/upload/1776107095.png"]'),
  ('Antodine','Famotidine','40 mg','Tablets',false,'Stomach and digestion','انتودين',93.0,'30 film-coated tablets',null,'https://dwaprices.com/med.php?id=817','["https://dwaprices.com/upload/1776533993.png"]'),
  ('Zyrtec Syrup','Cetirizine','0.1%','Syrup',false,'Allergy','زيرتك شراب',51.0,'100 ml syrup',null,'https://dwaprices.com/med.php?id=12962','["https://dwaprices.com/upload/1738314516.jpg"]'),
  ('Telfast Suspension','Fexofenadine','30 mg/5 ml','Suspension',false,'Allergy','تلفاست',63.0,'100 ml suspension',null,'https://dwaprices.com/med.php?id=11246','["https://dwaprices.com/upload/1636736413.jpg"]'),
  ('Fenistil Drops','Dimetindene maleate','1 mg/ml','Drops',false,'Allergy','فنيستيل',34.0,'15 ml oral drops',null,'https://dwaprices.com/med.php?id=4788','["https://dwaprices.com/upload/1634163723.jpg"]'),
  ('Vitacid C','Vitamin C','1 g','Effervescent',false,'Vitamins and supplements','فيتاسيد سي',54.0,'12 effervescent tablets',null,'https://dwaprices.com/med.php?id=29454','["https://dwaprices.com/upload/1790359322.png"]'),
  ('Pregnacare','Multivitamins + Minerals','30 tablets','Tablets',false,'Women''s health','بريجناكير',220.0,'30 film-coated tablets','2026-03-09','https://dwaprices.com/med.php?id=25176','["https://dwaprices.com/upload/1737156222.jpg"]'),
  ('Depovit B12','Hydroxocobalamin','1000 mcg/ml','Ampoule',false,'Vitamins and supplements','ديبوفيت',85.0,'5 ampoules (IM)',null,'https://dwaprices.com/med.php?id=17293','["https://dwaprices.com/upload/1783951512.png"]'),
  ('Perfectil Original','Multivitamins + Minerals + Biotin','30 tablets','Tablets',false,'Vitamins and supplements','بيرفيكتيل اوريجينال',350.0,'30 tablets','2026-02-02','https://dwaprices.com/med.php?id=9775','["https://dwaprices.com/upload/1728039338.jpg"]'),
  ('Daktacort','Miconazole + Hydrocortisone','15 g','Cream',false,'Skin','دكتاكورت كريم',48.0,'15 g cream',null,'https://dwaprices.com/med.php?id=3287','["https://dwaprices.com/upload/1779479743.png"]'),
  ('Garamycin','Gentamicin','0.1%','Cream',false,'Skin','جاراميسين',22.0,'15 g cream',null,'https://dwaprices.com/med.php?id=19561','["https://dwaprices.com/upload/1779237902.png"]'),
  ('Daktarin Cream','Miconazole','2%','Cream',false,'Skin','دكتارين',28.0,'15 g cream',null,'https://dwaprices.com/med.php?id=17067','["https://dwaprices.com/upload/1783522721.png"]'),
  ('Vigamox','Moxifloxacin','0.5%','Eye drops',true,'Eye and ear','فيجاموكس',128.0,'5 ml eye drops','2025-07-31','https://dwaprices.com/med.php?id=29299','["https://dwaprices.com/upload/1790354290.png"]'),
  ('Polyfresh','Sodium hyaluronate','0.2%','Eye drops',false,'Eye and ear','بولي فريش',75.0,'10 ml eye drops',null,'https://dwaprices.com/med.php?id=25039','["https://dwaprices.com/upload/1736831990.jpg"]'),
  ('Dexaflox','Ofloxacin + Dexamethasone','5 ml','Eye drops',true,'Eye and ear','ديكسافلوكس قطرة عين',53.0,'5 ml eye drops',null,'https://dwaprices.com/med.php?id=3533','["https://dwaprices.com/upload/1780063617.png"]'),
  ('Glucophage XR','Metformin','1000 mg','Tablets',true,'Diabetes','جلوكوفاج اكس ار',150.0,'30 extended-release tablets','2026-06-02','https://dwaprices.com/med.php?id=5609','["https://dwaprices.com/upload/1781900172.png"]'),
  ('Diamicron MR','Gliclazide','30 mg','Tablets',true,'Diabetes','دياميكرون ام ار',80.0,'30 modified-release tablets',null,'https://dwaprices.com/med.php?id=3598','["https://dwaprices.com/upload/1780067110.png"]'),
  ('Amaryl M','Glimepiride + Metformin','2/500 mg','Tablets',true,'Diabetes','اماريل ام',102.0,'30 film-coated tablets',null,'https://dwaprices.com/med.php?id=493','["https://dwaprices.com/upload/1776114950.png"]'),
  ('Glucovance','Metformin + Glibenclamide','500/5 mg','Tablets',true,'Diabetes','جلوكوفانس',74.0,'30 film-coated tablets',null,'https://dwaprices.com/med.php?id=19944','["https://dwaprices.com/upload/1779619635.png"]'),
  ('Concor Plus','Bisoprolol + Hydrochlorothiazide','5/12.5 mg','Tablets',true,'Heart and blood pressure','كونكور',72.0,'30 film-coated tablets',null,'https://dwaprices.com/med.php?id=2976','["https://dwaprices.com/upload/1779119034.png"]'),
  ('Erastapex','Olmesartan','20 mg','Tablets',true,'Heart and blood pressure','ايراستابكس',75.0,'30 film-coated tablets','2024-10-27','https://dwaprices.com/med.php?id=18498','["https://dwaprices.com/upload/1777937729.png"]'),
  ('Nevilob','Nebivolol','5 mg','Tablets',true,'Heart and blood pressure','نيفيلوب',99.0,'21 tablets','2024-06-13','https://dwaprices.com/med.php?id=8782','["https://dwaprices.com/upload/1785178535.png"]'),
  ('Natrilix SR','Indapamide','1.5 mg','Tablets',true,'Heart and blood pressure','ناتريليكس اس ار',85.0,'30 sustained-release tablets',null,'https://dwaprices.com/med.php?id=8601','["https://dwaprices.com/upload/1785173686.png"]'),
  ('Gynera','Ethinyl estradiol + Gestodene','21 tablets','Tablets',true,'Women''s health','جينيرا',124.0,'21 coated tablets',null,'https://dwaprices.com/med.php?id=5804','["https://dwaprices.com/upload/1736728062.jpg"]'),
  ('Cerazette','Desogestrel','75 mcg','Tablets',true,'Women''s health','سيرازيت',100.0,'28 tablets',null,'https://dwaprices.com/med.php?id=16145','["https://dwaprices.com/upload/1782311159.png"]'),
  ('Yaz','Ethinyl estradiol + Drospirenone','0.02/3 mg','Tablets',true,'Women''s health','ياز',268.0,'28 tablets',null,'https://dwaprices.com/med.php?id=29798','["https://dwaprices.com/upload/1739094492.png"]'),
  ('Contraplan II','Levonorgestrel','0.75 mg','Capsules',true,'Women''s health','كونترابلان ii',40.0,'4 capsules',null,'https://dwaprices.com/med.php?id=16758','["https://dwaprices.com/upload/1772788832.png"]')
) v(t, a, s, f, rx, c, ar, p, pk, y, src, im)
on conflict (trade_name, strength, form) do nothing;
insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
select p.id, m.id, x.status, case x.status when 'available' then 10 + (x.k * 7) % 40 when 'low' then 1 + x.k % 4 else 0 end,
       now() - make_interval(hours => (2 + (abs(hashtext(p.name)) % 13 + m.id * 7) % 36)::int)
  from public.pharmacies p cross join public.medicines m
 cross join lateral (select (abs(hashtext(p.name)) % 11 + m.id * 3) % 10 as k) x0
 cross join lateral (select x0.k, case when x0.k < 6 then 'available' when x0.k < 8 then 'low' else 'out' end as status) x
 where p.status in ('approved', 'pending') and not exists (select 1 from public.stock s where s.pharmacy_id = p.id and s.medicine_id = m.id);

-- the patient only sees medicines that are on the market
create or replace function public.list_medicines(p_query text default '')
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(m) order by m.trade_name), '[]') from public.medicines m
   where m.on_market and (p_query = '' or m.trade_name ilike '%' || p_query || '%' or m.active_ingredient ilike '%' || p_query || '%'
      or m.name_ar like '%' || p_query || '%');
$$;

drop function if exists public.search_medicine(text, text, float8, float8, float8);
create or replace function public.search_medicine(p_token text, p_query text, p_lat float8, p_lng float8,
                                                  p_radius_km float8 default 5, p_medicine bigint default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); med public.medicines; results jsonb; alts jsonb; ar text; q text := trim(coalesce(p_query, ''));
begin
  if q = '' and p_medicine is null then raise exception 'Please write the medicine name.'; end if;
  if p_medicine is not null then
    select * into med from public.medicines where id = p_medicine and on_market;
  end if;
  if med.id is null then                                                       -- 6.1: trade name (English or Arabic) or active ingredient
    select * into med from public.medicines
     where on_market and (trade_name ilike q || '%' or active_ingredient ilike q || '%' or trade_name ilike '%' || q || '%'
        or name_ar like '%' || q || '%')
     order by (lower(trade_name) = lower(q)) desc, (name_ar = q) desc, (trade_name ilike q || '%') desc,
              (form in ('Tablets', 'Capsules')) desc, trade_name, id
     limit 1;
  end if;
  if q = '' then q := med.trade_name; end if;
  select area into ar from public.users where id = uid;
  if med.id is null then
    insert into public.searches (patient_id, query, area, lat, lng, found) values (uid, q, ar, p_lat, p_lng, false);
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
       and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km) q2;
  insert into public.searches (patient_id, medicine_id, query, area, lat, lng, found)          -- 6.3
  values (uid, med.id, q, ar, p_lat, p_lng, jsonb_array_length(results) > 0);
  alts := '[]';
  if jsonb_array_length(results) = 0 then                                     -- 8.1, 8.2
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
             'form', m.form, 'pharmacies_nearby', (select count(*) from public.stock s join public.pharmacies p on p.id = s.pharmacy_id
               where s.medicine_id = m.id and s.status in ('available', 'low') and p.status = 'approved'
                 and public._km(p_lat, p_lng, p.lat, p.lng) <= p_radius_km))), '[]')
      into alts from public.medicines m
     where m.on_market and m.active_ingredient = med.active_ingredient and m.strength = med.strength and m.id <> med.id;
  end if;
  return jsonb_build_object('medicine', to_jsonb(med), 'results', results, 'alternatives', alts);
end $$;
revoke all on function public.search_medicine(text, text, float8, float8, float8, bigint) from public;
grant execute on function public.search_medicine(text, text, float8, float8, float8, bigint) to anon, authenticated;
