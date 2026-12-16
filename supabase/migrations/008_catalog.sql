-- 008: a full medicine catalog (common medicines on the Egyptian market), grouped by category,
-- and the search can take the exact medicine the patient picked from the list (same trade name, different strength or form).

alter table public.medicines add column if not exists category text;

insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only, category, name_ar)
select v.t, v.a, v.s, v.f, v.rx, v.c, v.ar from (values
  ('Panadol', 'Paracetamol', '500 mg', 'Tablets', false, 'Pain and fever', 'بنادول'),
  ('Abimol', 'Paracetamol', '500 mg', 'Tablets', false, 'Pain and fever', 'أبيمول'),
  ('Cetal', 'Paracetamol', '500 mg', 'Tablets', false, 'Pain and fever', 'سيتال'),
  ('Brufen', 'Ibuprofen', '400 mg', 'Tablets', false, 'Pain and fever', 'بروفين'),
  ('Cataflam', 'Diclofenac potassium', '50 mg', 'Tablets', false, 'Pain and fever', 'كتافلام'),
  ('Augmentin', 'Amoxicillin + Clavulanic acid', '1 g', 'Tablets', true, 'Antibiotics', 'أوجمنتين'),
  ('Hibiotic', 'Amoxicillin + Clavulanic acid', '1 g', 'Tablets', true, 'Antibiotics', 'هايبيوتك'),
  ('Megamox', 'Amoxicillin + Clavulanic acid', '1 g', 'Tablets', true, 'Antibiotics', 'ميجاموكس'),
  ('Eltroxin', 'Levothyroxine', '50 mcg', 'Tablets', true, 'Thyroid', 'التروكسين'),
  ('Euthyrox', 'Levothyroxine', '50 mcg', 'Tablets', true, 'Thyroid', 'يوثيروكس'),
  ('Concor', 'Bisoprolol', '5 mg', 'Tablets', true, 'Heart and blood pressure', 'كونكور'),
  ('Bisocard', 'Bisoprolol', '5 mg', 'Tablets', true, 'Heart and blood pressure', 'بيسوكارد'),
  ('Glucophage', 'Metformin', '850 mg', 'Tablets', true, 'Diabetes', 'جلوكوفاج'),
  ('Cidophage', 'Metformin', '850 mg', 'Tablets', true, 'Diabetes', 'سيدوفاج'),
  ('Mixtard 30', 'Human insulin', '100 IU/ml', 'Vial', true, 'Diabetes', 'ميكستارد ٣٠'),
  ('Insulatard', 'Human insulin (isophane)', '100 IU/ml', 'Vial', true, 'Diabetes', 'انسولاتارد'),
  ('Lantus', 'Insulin glargine', '100 IU/ml', 'Pen', true, 'Diabetes', 'لانتوس'),
  ('Nexium', 'Esomeprazole', '40 mg', 'Tablets', false, 'Stomach and digestion', 'نيكسيوم'),
  ('Esmatac', 'Esomeprazole', '40 mg', 'Tablets', false, 'Stomach and digestion', 'إزماتاك'),
  ('Antinal', 'Nifuroxazide', '200 mg', 'Capsules', false, 'Stomach and digestion', 'أنتينال'),
  ('Ventolin', 'Salbutamol', '100 mcg', 'Inhaler', true, 'Chest, cough and cold', 'فنتولين'),
  ('Farcolin', 'Salbutamol', '100 mcg', 'Inhaler', true, 'Chest, cough and cold', 'فاركولين'),
  ('Zyrtec', 'Cetirizine', '10 mg', 'Tablets', false, 'Allergy', 'زيرتك'),
  ('Allear', 'Cetirizine', '10 mg', 'Tablets', false, 'Allergy', 'أليير'),
  ('Lipitor', 'Atorvastatin', '20 mg', 'Tablets', true, 'Cholesterol', 'ليبيتور'),
  ('Ator', 'Atorvastatin', '20 mg', 'Tablets', true, 'Cholesterol', 'أتور'),
  ('Plavix', 'Clopidogrel', '75 mg', 'Tablets', true, 'Blood thinners and circulation', 'بلافيكس'),
  ('Clopex', 'Clopidogrel', '75 mg', 'Tablets', true, 'Blood thinners and circulation', 'كلوبكس'),
  ('Depakine Chrono', 'Sodium valproate', '500 mg', 'Tablets', true, 'Nerves and epilepsy', 'ديباكين كرونو'),
  ('Tegretol', 'Carbamazepine', '200 mg', 'Tablets', true, 'Nerves and epilepsy', 'تجريتول'),
  ('Panadol Extra', 'Paracetamol + Caffeine', '500/65 mg', 'Tablets', false, 'Pain and fever', 'بنادول إكسترا'),
  ('Adol', 'Paracetamol', '500 mg', 'Tablets', false, 'Pain and fever', 'أدول'),
  ('Cetal', 'Paracetamol', '120 mg/5 ml', 'Syrup', false, 'Pain and fever', 'سيتال شراب'),
  ('Brufen', 'Ibuprofen', '600 mg', 'Tablets', false, 'Pain and fever', 'بروفين ٦٠٠'),
  ('Brufen', 'Ibuprofen', '100 mg/5 ml', 'Syrup', false, 'Pain and fever', 'بروفين شراب'),
  ('Novalgin', 'Metamizole sodium', '500 mg', 'Tablets', false, 'Pain and fever', 'نوفالجين'),
  ('Ponstan Forte', 'Mefenamic acid', '500 mg', 'Tablets', false, 'Pain and fever', 'بونستان فورت'),
  ('Voltaren', 'Diclofenac sodium', '75 mg/3 ml', 'Ampoule', true, 'Pain and fever', 'فولتارين حقن'),
  ('Voltaren Emulgel', 'Diclofenac diethylamine', '1%', 'Gel', false, 'Pain and fever', 'فولتارين جل'),
  ('Ketolac', 'Ketorolac', '10 mg', 'Tablets', true, 'Pain and fever', 'كيتولاك'),
  ('Celebrex', 'Celecoxib', '200 mg', 'Capsules', true, 'Pain and fever', 'سيليبريكس'),
  ('Arcoxia', 'Etoricoxib', '90 mg', 'Tablets', true, 'Pain and fever', 'أركوكسيا'),
  ('Mobic', 'Meloxicam', '15 mg', 'Tablets', true, 'Pain and fever', 'موبيك'),
  ('Augmentin', 'Amoxicillin + Clavulanic acid', '625 mg', 'Tablets', true, 'Antibiotics', 'أوجمنتين ٦٢٥'),
  ('Augmentin', 'Amoxicillin + Clavulanic acid', '457 mg/5 ml', 'Suspension', true, 'Antibiotics', 'أوجمنتين شراب'),
  ('Curam', 'Amoxicillin + Clavulanic acid', '1 g', 'Tablets', true, 'Antibiotics', 'كيورام'),
  ('Amoxil', 'Amoxicillin', '500 mg', 'Capsules', true, 'Antibiotics', 'أموكسيل'),
  ('Flumox', 'Amoxicillin + Flucloxacillin', '500 mg', 'Capsules', true, 'Antibiotics', 'فلوموكس'),
  ('Zithromax', 'Azithromycin', '500 mg', 'Tablets', true, 'Antibiotics', 'زيثروماكس'),
  ('Xithrone', 'Azithromycin', '500 mg', 'Tablets', true, 'Antibiotics', 'زيثرون'),
  ('Klacid', 'Clarithromycin', '500 mg', 'Tablets', true, 'Antibiotics', 'كلاسيد'),
  ('Ciprobay', 'Ciprofloxacin', '500 mg', 'Tablets', true, 'Antibiotics', 'سيبروباي'),
  ('Tavanic', 'Levofloxacin', '500 mg', 'Tablets', true, 'Antibiotics', 'تافانيك'),
  ('Levoxin', 'Levofloxacin', '500 mg', 'Tablets', true, 'Antibiotics', 'ليفوكسين'),
  ('Suprax', 'Cefixime', '400 mg', 'Capsules', true, 'Antibiotics', 'سوبراكس'),
  ('Zinnat', 'Cefuroxime', '500 mg', 'Tablets', true, 'Antibiotics', 'زينات'),
  ('Zinnat', 'Cefuroxime', '125 mg/5 ml', 'Suspension', true, 'Antibiotics', 'زينات شراب'),
  ('Rocephin', 'Ceftriaxone', '1 g', 'Vial', true, 'Antibiotics', 'روسيفين'),
  ('Flagyl', 'Metronidazole', '500 mg', 'Tablets', true, 'Antibiotics', 'فلاجيل'),
  ('Doxymycin', 'Doxycycline', '100 mg', 'Capsules', true, 'Antibiotics', 'دوكسيمايسين'),
  ('Diflucan', 'Fluconazole', '150 mg', 'Capsules', true, 'Fungal, viral and worm infections', 'ديفلوكان'),
  ('Daktarin', 'Miconazole', '2%', 'Oral gel', false, 'Fungal, viral and worm infections', 'دكتارين جل'),
  ('Lamisil', 'Terbinafine', '1%', 'Cream', false, 'Fungal, viral and worm infections', 'لاميزيل'),
  ('Canesten', 'Clotrimazole', '1%', 'Cream', false, 'Fungal, viral and worm infections', 'كانستين'),
  ('Zovirax', 'Aciclovir', '5%', 'Cream', false, 'Fungal, viral and worm infections', 'زوفيراكس كريم'),
  ('Zovirax', 'Aciclovir', '400 mg', 'Tablets', true, 'Fungal, viral and worm infections', 'زوفيراكس'),
  ('Tamiflu', 'Oseltamivir', '75 mg', 'Capsules', true, 'Fungal, viral and worm infections', 'تاميفلو'),
  ('Vermox', 'Mebendazole', '100 mg', 'Tablets', false, 'Fungal, viral and worm infections', 'فيرموكس'),
  ('Alzental', 'Albendazole', '400 mg', 'Tablets', false, 'Fungal, viral and worm infections', 'ألزنتال'),
  ('Glucophage', 'Metformin', '500 mg', 'Tablets', true, 'Diabetes', 'جلوكوفاج ٥٠٠'),
  ('Glucophage', 'Metformin', '1000 mg', 'Tablets', true, 'Diabetes', 'جلوكوفاج ١٠٠٠'),
  ('Amaryl', 'Glimepiride', '2 mg', 'Tablets', true, 'Diabetes', 'أماريل ٢'),
  ('Amaryl', 'Glimepiride', '4 mg', 'Tablets', true, 'Diabetes', 'أماريل ٤'),
  ('Diamicron MR', 'Gliclazide', '60 mg', 'Tablets', true, 'Diabetes', 'دياميكرون'),
  ('Januvia', 'Sitagliptin', '100 mg', 'Tablets', true, 'Diabetes', 'جانوفيا'),
  ('Janumet', 'Sitagliptin + Metformin', '50/1000 mg', 'Tablets', true, 'Diabetes', 'جانوميت'),
  ('Galvus', 'Vildagliptin', '50 mg', 'Tablets', true, 'Diabetes', 'جالفس'),
  ('Galvus Met', 'Vildagliptin + Metformin', '50/1000 mg', 'Tablets', true, 'Diabetes', 'جالفس ميت'),
  ('Jardiance', 'Empagliflozin', '10 mg', 'Tablets', true, 'Diabetes', 'جارديانس'),
  ('Forxiga', 'Dapagliflozin', '10 mg', 'Tablets', true, 'Diabetes', 'فورزيجا'),
  ('NovoRapid', 'Insulin aspart', '100 IU/ml', 'Pen', true, 'Diabetes', 'نوفورابيد'),
  ('Actrapid', 'Human insulin (regular)', '100 IU/ml', 'Vial', true, 'Diabetes', 'أكترابيد'),
  ('Concor', 'Bisoprolol', '10 mg', 'Tablets', true, 'Heart and blood pressure', 'كونكور ١٠'),
  ('Tenormin', 'Atenolol', '50 mg', 'Tablets', true, 'Heart and blood pressure', 'تينورمين'),
  ('Inderal', 'Propranolol', '40 mg', 'Tablets', true, 'Heart and blood pressure', 'إندرال'),
  ('Dilatrend', 'Carvedilol', '25 mg', 'Tablets', true, 'Heart and blood pressure', 'ديلاتريند'),
  ('Capoten', 'Captopril', '25 mg', 'Tablets', true, 'Heart and blood pressure', 'كابوتين'),
  ('Tritace', 'Ramipril', '5 mg', 'Tablets', true, 'Heart and blood pressure', 'تريتاس'),
  ('Zestril', 'Lisinopril', '10 mg', 'Tablets', true, 'Heart and blood pressure', 'زستريل'),
  ('Coversyl', 'Perindopril', '5 mg', 'Tablets', true, 'Heart and blood pressure', 'كوفرسيل'),
  ('Cozaar', 'Losartan', '50 mg', 'Tablets', true, 'Heart and blood pressure', 'كوزار'),
  ('Diovan', 'Valsartan', '80 mg', 'Tablets', true, 'Heart and blood pressure', 'ديوفان ٨٠'),
  ('Diovan', 'Valsartan', '160 mg', 'Tablets', true, 'Heart and blood pressure', 'ديوفان ١٦٠'),
  ('Co-Diovan', 'Valsartan + Hydrochlorothiazide', '160/12.5 mg', 'Tablets', true, 'Heart and blood pressure', 'كو ديوفان'),
  ('Exforge', 'Amlodipine + Valsartan', '5/160 mg', 'Tablets', true, 'Heart and blood pressure', 'إكسفورج'),
  ('Norvasc', 'Amlodipine', '5 mg', 'Tablets', true, 'Heart and blood pressure', 'نورفاسك'),
  ('Micardis', 'Telmisartan', '40 mg', 'Tablets', true, 'Heart and blood pressure', 'ميكارديس'),
  ('Lasix', 'Furosemide', '40 mg', 'Tablets', true, 'Heart and blood pressure', 'لازكس'),
  ('Aldactone', 'Spironolactone', '25 mg', 'Tablets', true, 'Heart and blood pressure', 'ألداكتون'),
  ('Lanoxin', 'Digoxin', '0.25 mg', 'Tablets', true, 'Heart and blood pressure', 'لانوكسين'),
  ('Aspocid', 'Aspirin', '75 mg', 'Tablets', false, 'Blood thinners and circulation', 'أسبوسيد'),
  ('Aspirin Protect', 'Aspirin', '100 mg', 'Tablets', false, 'Blood thinners and circulation', 'أسبرين بروتكت'),
  ('Marevan', 'Warfarin', '5 mg', 'Tablets', true, 'Blood thinners and circulation', 'ماريفان'),
  ('Xarelto', 'Rivaroxaban', '20 mg', 'Tablets', true, 'Blood thinners and circulation', 'زاريلتو'),
  ('Eliquis', 'Apixaban', '5 mg', 'Tablets', true, 'Blood thinners and circulation', 'إليكويس'),
  ('Pradaxa', 'Dabigatran', '110 mg', 'Capsules', true, 'Blood thinners and circulation', 'براداكسا'),
  ('Clexane', 'Enoxaparin', '40 mg/0.4 ml', 'Syringe', true, 'Blood thinners and circulation', 'كليكسان'),
  ('Daflon', 'Diosmin + Hesperidin', '500 mg', 'Tablets', false, 'Blood thinners and circulation', 'دافلون'),
  ('Lipitor', 'Atorvastatin', '40 mg', 'Tablets', true, 'Cholesterol', 'ليبيتور ٤٠'),
  ('Crestor', 'Rosuvastatin', '10 mg', 'Tablets', true, 'Cholesterol', 'كريستور ١٠'),
  ('Crestor', 'Rosuvastatin', '20 mg', 'Tablets', true, 'Cholesterol', 'كريستور ٢٠'),
  ('Zocor', 'Simvastatin', '20 mg', 'Tablets', true, 'Cholesterol', 'زوكور'),
  ('Lipanthyl', 'Fenofibrate', '145 mg', 'Tablets', true, 'Cholesterol', 'ليبانثيل'),
  ('Nexium', 'Esomeprazole', '20 mg', 'Tablets', false, 'Stomach and digestion', 'نيكسيوم ٢٠'),
  ('Controloc', 'Pantoprazole', '40 mg', 'Tablets', false, 'Stomach and digestion', 'كونترولوك'),
  ('Gastrazole', 'Omeprazole', '20 mg', 'Capsules', false, 'Stomach and digestion', 'جاسترازول'),
  ('Risek', 'Omeprazole', '20 mg', 'Capsules', false, 'Stomach and digestion', 'ريسك'),
  ('Motilium', 'Domperidone', '10 mg', 'Tablets', false, 'Stomach and digestion', 'موتيليوم'),
  ('Motilium', 'Domperidone', '1 mg/ml', 'Suspension', false, 'Stomach and digestion', 'موتيليوم شراب'),
  ('Primperan', 'Metoclopramide', '10 mg', 'Tablets', false, 'Stomach and digestion', 'بريمبران'),
  ('Buscopan', 'Hyoscine butylbromide', '10 mg', 'Tablets', false, 'Stomach and digestion', 'بسكوبان'),
  ('Duspatalin', 'Mebeverine', '135 mg', 'Tablets', false, 'Stomach and digestion', 'دوسباتالين'),
  ('Colospasmin', 'Mebeverine', '135 mg', 'Tablets', false, 'Stomach and digestion', 'كولوسبازمين'),
  ('Imodium', 'Loperamide', '2 mg', 'Capsules', false, 'Stomach and digestion', 'إيموديوم'),
  ('Dulcolax', 'Bisacodyl', '5 mg', 'Tablets', false, 'Stomach and digestion', 'دولكولاكس'),
  ('Duphalac', 'Lactulose', '667 mg/ml', 'Syrup', false, 'Stomach and digestion', 'دوفالاك'),
  ('Smecta', 'Diosmectite', '3 g', 'Sachet', false, 'Stomach and digestion', 'سمكتا'),
  ('Claritine', 'Loratadine', '10 mg', 'Tablets', false, 'Allergy', 'كلاريتين'),
  ('Aerius', 'Desloratadine', '5 mg', 'Tablets', false, 'Allergy', 'إيريوس'),
  ('Telfast', 'Fexofenadine', '120 mg', 'Tablets', false, 'Allergy', 'تلفاست ١٢٠'),
  ('Telfast', 'Fexofenadine', '180 mg', 'Tablets', false, 'Allergy', 'تلفاست ١٨٠'),
  ('Xyzal', 'Levocetirizine', '5 mg', 'Tablets', false, 'Allergy', 'زيزال'),
  ('Ventolin', 'Salbutamol', '2 mg/5 ml', 'Syrup', true, 'Chest, cough and cold', 'فنتولين شراب'),
  ('Symbicort', 'Budesonide + Formoterol', '160/4.5 mcg', 'Inhaler', true, 'Chest, cough and cold', 'سيمبيكورت'),
  ('Seretide', 'Fluticasone + Salmeterol', '250/50 mcg', 'Inhaler', true, 'Chest, cough and cold', 'سيريتايد'),
  ('Pulmicort', 'Budesonide', '0.5 mg/2 ml', 'Nebuliser', true, 'Chest, cough and cold', 'بولميكورت'),
  ('Singulair', 'Montelukast', '10 mg', 'Tablets', true, 'Chest, cough and cold', 'سينجولير'),
  ('Mucosolvan', 'Ambroxol', '30 mg', 'Tablets', false, 'Chest, cough and cold', 'ميوكوسولفان'),
  ('Fluimucil', 'Acetylcysteine', '600 mg', 'Effervescent', false, 'Chest, cough and cold', 'فلوميوسيل'),
  ('Otrivin', 'Xylometazoline', '0.1%', 'Nasal spray', false, 'Chest, cough and cold', 'أوتريفين'),
  ('Avamys', 'Fluticasone furoate', '27.5 mcg', 'Nasal spray', true, 'Chest, cough and cold', 'أفاميس'),
  ('Eltroxin', 'Levothyroxine', '100 mcg', 'Tablets', true, 'Thyroid', 'التروكسين ١٠٠'),
  ('Euthyrox', 'Levothyroxine', '100 mcg', 'Tablets', true, 'Thyroid', 'يوثيروكس ١٠٠'),
  ('Neo-Mercazole', 'Carbimazole', '5 mg', 'Tablets', true, 'Thyroid', 'نيوميركازول'),
  ('Lamictal', 'Lamotrigine', '50 mg', 'Tablets', true, 'Nerves and epilepsy', 'لاميكتال'),
  ('Keppra', 'Levetiracetam', '500 mg', 'Tablets', true, 'Nerves and epilepsy', 'كيبرا'),
  ('Neurontin', 'Gabapentin', '300 mg', 'Capsules', true, 'Nerves and epilepsy', 'نيورونتين'),
  ('Lyrica', 'Pregabalin', '75 mg', 'Capsules', true, 'Nerves and epilepsy', 'ليريكا'),
  ('Sinemet', 'Carbidopa + Levodopa', '25/250 mg', 'Tablets', true, 'Nerves and epilepsy', 'سينيميت'),
  ('Cipralex', 'Escitalopram', '10 mg', 'Tablets', true, 'Mental health', 'سيبرالكس'),
  ('Lustral', 'Sertraline', '50 mg', 'Tablets', true, 'Mental health', 'لوسترال'),
  ('Prozac', 'Fluoxetine', '20 mg', 'Capsules', true, 'Mental health', 'بروزاك'),
  ('Cymbalta', 'Duloxetine', '60 mg', 'Capsules', true, 'Mental health', 'سيمبالتا'),
  ('Seroquel', 'Quetiapine', '25 mg', 'Tablets', true, 'Mental health', 'سيروكويل'),
  ('Risperdal', 'Risperidone', '2 mg', 'Tablets', true, 'Mental health', 'ريسبردال'),
  ('Neurobion', 'Vitamins B1 + B6 + B12', '100/200/0.2 mg', 'Tablets', false, 'Vitamins and supplements', 'نيوروبيون'),
  ('Milga', 'Benfotiamine + Vitamin B6', '40/40 mg', 'Tablets', false, 'Vitamins and supplements', 'ميلجا'),
  ('Vidrop', 'Cholecalciferol (Vitamin D3)', '2800 IU/ml', 'Drops', false, 'Vitamins and supplements', 'فيدروب'),
  ('Devarol-S', 'Cholecalciferol (Vitamin D3)', '200000 IU', 'Ampoule', false, 'Vitamins and supplements', 'ديفارول إس'),
  ('Osteocare', 'Calcium + Magnesium + Zinc + Vitamin D3', '400 mg calcium', 'Tablets', false, 'Vitamins and supplements', 'أوستيوكير'),
  ('Feroglobin B12', 'Iron + Folic acid + Vitamin B12', '30 capsules', 'Capsules', false, 'Vitamins and supplements', 'فيروجلوبين'),
  ('C-Retard', 'Vitamin C', '500 mg', 'Capsules', false, 'Vitamins and supplements', 'سي ريتارد'),
  ('Fucidin', 'Fusidic acid', '2%', 'Cream', false, 'Skin', 'فيوسيدين'),
  ('Fucicort', 'Fusidic acid + Betamethasone', '2%/0.1%', 'Cream', true, 'Skin', 'فيوسيكورت'),
  ('Betadine', 'Povidone iodine', '10%', 'Solution', false, 'Skin', 'بيتادين'),
  ('Mebo', 'Beta-sitosterol', '0.25%', 'Ointment', false, 'Skin', 'ميبو'),
  ('Bepanthen', 'Dexpanthenol', '5%', 'Ointment', false, 'Skin', 'بيبانثين'),
  ('Dermovate', 'Clobetasol propionate', '0.05%', 'Cream', true, 'Skin', 'ديرموفيت'),
  ('Elica', 'Mometasone furoate', '0.1%', 'Cream', true, 'Skin', 'إليكا'),
  ('Differin', 'Adapalene', '0.1%', 'Gel', true, 'Skin', 'ديفرين'),
  ('Tobradex', 'Tobramycin + Dexamethasone', '0.3%/0.1%', 'Eye drops', true, 'Eye and ear', 'توبرادكس'),
  ('Tobrex', 'Tobramycin', '0.3%', 'Eye drops', true, 'Eye and ear', 'توبركس'),
  ('Systane Ultra', 'Polyethylene glycol + Propylene glycol', '0.4%/0.3%', 'Eye drops', false, 'Eye and ear', 'سيستين ألترا'),
  ('Otosporin', 'Polymyxin B + Neomycin + Hydrocortisone', '5 ml', 'Ear drops', true, 'Eye and ear', 'أوتوسبورين'),
  ('Duphaston', 'Dydrogesterone', '10 mg', 'Tablets', true, 'Women''s health', 'دوفاستون'),
  ('Utrogestan', 'Progesterone', '200 mg', 'Capsules', true, 'Women''s health', 'يوتروجستان'),
  ('Yasmin', 'Drospirenone + Ethinylestradiol', '3/0.03 mg', 'Tablets', true, 'Women''s health', 'ياسمين'),
  ('Clomid', 'Clomifene', '50 mg', 'Tablets', true, 'Women''s health', 'كلوميد'),
  ('Omnic', 'Tamsulosin', '0.4 mg', 'Capsules', true, 'Urology and men', 'أومنيك'),
  ('Proscar', 'Finasteride', '5 mg', 'Tablets', true, 'Urology and men', 'بروسكار'),
  ('Cialis', 'Tadalafil', '20 mg', 'Tablets', true, 'Urology and men', 'سياليس'),
  ('Viagra', 'Sildenafil', '50 mg', 'Tablets', true, 'Urology and men', 'فياجرا'),
  ('Fosamax', 'Alendronate', '70 mg', 'Tablets', true, 'Bones and joints', 'فوساماكس'),
  ('Zyloric', 'Allopurinol', '100 mg', 'Tablets', true, 'Bones and joints', 'زيلوريك'),
  ('One-Alpha', 'Alfacalcidol', '1 mcg', 'Capsules', true, 'Bones and joints', 'وان ألفا')
) v(t, a, s, f, rx, c, ar)
on conflict (trade_name, strength, form) do update set category = excluded.category,
  name_ar = coalesce(public.medicines.name_ar, excluded.name_ar);

-- every sample pharmacy gets a stock row for the new medicines (same pattern as the seed, nothing scarce on purpose)
insert into public.stock (pharmacy_id, medicine_id, status, quantity, updated_at)
select p.id, m.id, x.status, case x.status when 'available' then 10 + (x.k * 7) % 40 when 'low' then 1 + x.k % 4 else 0 end,
       now() - make_interval(hours => (2 + (abs(hashtext(p.name)) % 13 + m.id * 7) % 36)::int)
  from public.pharmacies p
 cross join public.medicines m
 cross join lateral (select (abs(hashtext(p.name)) % 11 + m.id * 3) % 10 as k) x0
 cross join lateral (select x0.k, case when x0.k < 6 then 'available' when x0.k < 8 then 'low' else 'out' end as status) x
 where p.status in ('approved', 'pending')
   and not exists (select 1 from public.stock s where s.pharmacy_id = p.id and s.medicine_id = m.id);

-- search: p_medicine is the exact medicine picked from the list; without it, the best match for the text
drop function if exists public.search_medicine(text, text, float8, float8, float8);
create or replace function public.search_medicine(p_token text, p_query text, p_lat float8, p_lng float8,
                                                  p_radius_km float8 default 5, p_medicine bigint default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); med public.medicines; results jsonb; alts jsonb; ar text; q text := trim(coalesce(p_query, ''));
begin
  if q = '' and p_medicine is null then raise exception 'Please write the medicine name.'; end if;
  if p_medicine is not null then
    select * into med from public.medicines where id = p_medicine;
  end if;
  if med.id is null then                                                       -- 6.1: trade name (English or Arabic) or active ingredient
    select * into med from public.medicines
     where trade_name ilike q || '%' or active_ingredient ilike q || '%' or trade_name ilike '%' || q || '%'
        or name_ar like '%' || q || '%'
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
     where m.active_ingredient = med.active_ingredient and m.strength = med.strength and m.id <> med.id;
  end if;
  return jsonb_build_object('medicine', to_jsonb(med), 'results', results, 'alternatives', alts);
end $$;
revoke all on function public.search_medicine(text, text, float8, float8, float8, bigint) from public;
grant execute on function public.search_medicine(text, text, float8, float8, float8, bigint) to anon, authenticated;
