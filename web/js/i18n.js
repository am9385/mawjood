// Arabic for the whole app. The pages are written in English; when the user picks Arabic, this file turns the page
// right-to-left and replaces every English text it knows (exact sentences first, then patterns with numbers and names).
// Data stays as it is: medicine trade names, pharmacy names and addresses.
const KEY = 'mawjood.lang';
export function getLang() { try { return localStorage.getItem(KEY) === 'ar' ? 'ar' : 'en'; } catch { return 'en'; } }
export function setLang(l) { try { localStorage.setItem(KEY, l); } catch { /* private mode */ } }

const D = {
  // header, menus
  'Home': 'الرئيسية', 'For pharmacies': 'للصيدليات', 'Create account': 'إنشاء حساب', 'Log in': 'تسجيل الدخول', 'Log out': 'خروج',
  'Find medicine': 'ابحث عن دواء', 'My reservations': 'حجوزاتي', 'Notifications': 'الإشعارات', 'Requests': 'الطلبات', 'Stock': 'المخزن',
  'Local demand': 'الطلب في منطقتك', 'Pharmacies': 'الصيدليات', 'Catalog': 'قائمة الأدوية', 'Reports': 'البلاغات', 'Shortage': 'تقرير النقص',
  'Main': 'الرئيسية', 'Pages': 'الصفحات', 'patient': 'مريض', 'pharmacist': 'صيدلي', 'admin': 'أدمن', 'Patient': 'مريض', 'Admin': 'الأدمن',
  'Mawjood': 'موجود', 'Mawjood Admin': 'أدمن موجود',

  // home
  'Which pharmacy in Alexandria has your medicine right now?': 'أنهي صيدلية في إسكندرية عندها الدواء بتاعك دلوقتي؟',
  'Search once and see every pharmacy in the city that has it, from Abu Qir to Hanoville. Order a pack or single strips and get a code at once: pick it up, or get it delivered.':
    'دور مرة واحدة وشوف كل صيدلية في المدينة عندها الدواء، من أبو قير لحد الهانوفيل. اطلب علبة أو شرايط وخد كود على طول: استلمه من الصيدلية أو يوصلك لحد البيت.',
  'Medicine name, e.g. Concor or كونكور': 'اسم الدواء، مثلاً كونكور أو Concor', 'Medicine name': 'اسم الدواء', 'Search': 'بحث',
  'Create a patient account': 'اعمل حساب مريض', 'Register your pharmacy': 'سجّل صيدليتك',
  'Mawjood searches the pharmacies of all Alexandria and shows the nearest first.': 'موجود بيدور في صيدليات إسكندرية كلها ويوريك الأقرب الأول.',
  'East to west along the coast': 'من الشرق للغرب على البحر', 'How it works': 'بيشتغل إزاي',
  'By trade name or active ingredient, in English or Arabic.': 'بالاسم التجاري أو المادة الفعالة، عربي أو إنجليزي.',
  'Compare': 'قارن', 'See the pharmacies that have it on a list or on the map, nearest first.': 'شوف الصيدليات اللي عندها الدواء في قائمة أو على الخريطة، الأقرب الأول.',
  'Reserve': 'احجز', 'Order': 'اطلب', 'Type how many packs or strips. The order is confirmed at once with a 4-digit code.': 'اكتب عدد العلب أو الشرايط. الطلب بيتأكد على طول بكود من 4 أرقام.',
  'Pick up or delivery': 'استلام أو توصيل', 'Show the code at the pharmacy within 2 hours, or give it to the delivery person.': 'وري الكود في الصيدلية خلال ساعتين، أو ادّيه للمندوب.',
  'Patients': 'المرضى', 'Search, reserve, get a message when a missing medicine comes back, and report wrong stock.':
    'دور واحجز، وجالك إشعار لما الدواء الناقص يرجع، وبلّغ لو المخزن غلط.',
  'Create an account': 'اعمل حساب',
  'Keep your stock up to date, upload it from Excel, handle pickup and delivery orders and see what people near you can not find.':
    'حدّث مخزنك أو ارفعه من Excel، وجهّز طلبات الاستلام والتوصيل، واعرف الناس اللي حواليك مش لاقيين إيه.',
  'Checks every pharmacy license, keeps the medicine list, reviews reports and reads the monthly shortage report.':
    'بيراجع رخصة كل صيدلية، ويظبط قائمة الأدوية، ويراجع البلاغات، ويقرا تقرير النقص كل شهر.',
  'Try the demo.': 'جرّب الديمو.', 'for patient': 'للمريض', ', pharmacist': '، الصيدلي', 'and admin': 'والأدمن',
  'and pharmacist': 'والصيدلي', '. The admin': '. الأدمن', 'logs in from the': 'بيدخل من', 'admin page': 'صفحة الأدمن',
  'Patients and pharmacists use the same page. Each one goes to their own pages after logging in.':
    'المريض والصيدلي بيدخلوا من نفس الصفحة، وكل واحد بيروح لصفحاته بعد الدخول.',
  'Change your password': 'غيّر كلمة السر', 'Current password': 'كلمة السر الحالية',
  'New password': 'كلمة السر الجديدة', 'New password again': 'كلمة السر الجديدة تاني', 'At least 8 characters.': '8 حروف على الأقل.',
  'Save the new password': 'احفظ كلمة السر الجديدة', 'The two new passwords are not the same.': 'كلمتين السر الجداد مش زي بعض.',
  'Password saved. Use the new one next time you log in.': 'كلمة السر اتحفظت. استخدم الجديدة المرة الجاية.',
  'Write your current password, then the new one two times. After the change, any other device where the admin is logged in has to log in again.':
    'اكتب كلمة السر الحالية، وبعدين الجديدة مرتين. بعد التغيير، أي جهاز تاني داخل بحساب الأدمن هيحتاج يدخل من جديد.',
  'Your current password is not right.': 'كلمة السر الحالية مش صح.', 'The new password must have at least 8 characters.': 'كلمة السر الجديدة لازم تكون 8 حروف على الأقل.',
  'The new password must be different from the current one.': 'كلمة السر الجديدة لازم تختلف عن الحالية.',
  'The password of a shared demo account can not be changed.': 'كلمة سر حساب الديمو المشترك مينفعش تتغير.',
  'Mawjood admin': 'أدمن موجود', 'Log in as admin': 'ادخل كأدمن', 'Back to Mawjood': 'ارجع لموجود',
  'This page is only for the Mawjood admin. From here you approve new pharmacies, keep the medicine list right and answer reports.':
    'الصفحة دي للأدمن بس. من هنا بتوافق على الصيدليات الجديدة، وتظبط قائمة الأدوية، وترد على البلاغات.',
  'This page is only for the admin. Patients and pharmacists log in from the normal page.':
    'الصفحة دي للأدمن بس. المريض والصيدلي بيدخلوا من صفحة الدخول العادية.',
  'Admin accounts log in from the admin page.': 'حساب الأدمن بيدخل من صفحة الأدمن.',

  // auth
  'Log in to Mawjood': 'الدخول لموجود',
  'Patients, pharmacists and the admin use the same page. Each one goes to their own pages after logging in.':
    'المريض والصيدلي والأدمن بيدخلوا من نفس الصفحة، وكل واحد بيروح لصفحاته بعد الدخول.',
  'Phone number': 'رقم الموبايل', 'Password': 'كلمة السر', 'Forgot your password?': 'نسيت كلمة السر؟',
  'Show password': 'إظهار كلمة السر', 'Hide password': 'إخفاء كلمة السر', 'Create a patient account ': 'اعمل حساب مريض',
  'We send a 6-digit code to your phone to check the number. Your district is where the search starts; you can change it at any time.':
    'هنبعتلك كود من 6 أرقام على موبايلك عشان نتأكد من الرقم. منطقتك هي اللي البحث بيبدأ منها، وتقدر تغيرها في أي وقت.',
  'Full name': 'الاسم بالكامل', 'Your district in Alexandria': 'منطقتك في إسكندرية', 'At least 8 characters.': '8 حروف على الأقل.',
  'Already have an account?': 'عندك حساب؟', 'Check your phone': 'شوف موبايلك', 'We sent a 6-digit code by SMS to': 'بعتنالك كود من 6 أرقام في رسالة على',
  '. It works for 5 minutes.': '. الكود شغال 5 دقايق.', 'Code from the SMS': 'الكود اللي في الرسالة', 'Verify': 'تأكيد', 'Send a new code': 'ابعت كود جديد',
  'This demo has no paid SMS service, so the message goes to a': 'الديمو ده مفيهوش خدمة رسايل مدفوعة، فالرسالة بتروح على',
  'demo phone': 'موبايل الديمو', 'that opens in a new tab.': 'اللي بيفتح في تبويب جديد.',
  'Reset your password': 'غيّر كلمة السر', 'We send a 6-digit code by SMS to your registered phone. Then you choose a new password.':
    'هنبعت كود من 6 أرقام على موبايلك المسجل، وبعدها تختار كلمة سر جديدة.',
  'Send code by SMS': 'ابعت الكود في رسالة', 'New password': 'كلمة السر الجديدة', 'Save new password': 'احفظ كلمة السر',
  'Messages': 'الرسايل', 'Open': 'افتح', 'Phone number, 01xxxxxxxxx': 'رقم الموبايل، 01xxxxxxxxx', 'Check for new messages': 'شوف لو فيه رسايل جديدة',
  'Demo only. In the real app these messages reach the phone by SMS.': 'للديمو بس. في التطبيق الحقيقي الرسايل دي بتوصل الموبايل SMS.',
  'Write a phone number to read its messages.': 'اكتب رقم موبايل عشان تقرا رسايله.', 'No messages for this number yet.': 'مفيش رسايل للرقم ده لسه.',
  'The admin checks the license first. After that, your pharmacy appears in the search of all Alexandria.':
    'الأدمن بيراجع الرخصة الأول، وبعدها صيدليتك بتظهر في البحث في إسكندرية كلها.',
  'The pharmacy': 'الصيدلية', 'Pharmacy name': 'اسم الصيدلية', 'Address': 'العنوان', 'Street, district': 'الشارع، المنطقة', 'District': 'المنطقة',
  'Pharmacy phone': 'تليفون الصيدلية', 'Working hours': 'مواعيد الشغل', 'The pharmacist': 'الصيدلي', 'Your name': 'اسمك',
  'Your mobile (used to log in)': 'موبايلك (بتدخل بيه)', 'Copy of the pharmacy license (image)': 'صورة رخصة الصيدلية',
  'Pin the pharmacy on the map': 'حدد مكان الصيدلية على الخريطة',
  'Click on the map where the pharmacy is. Choosing the district moves the map there.': 'دوس على مكان الصيدلية في الخريطة. لما تختار المنطقة الخريطة بتروح لها.',
  'Send registration': 'ابعت التسجيل', 'Registration sent': 'التسجيل اتبعت',
  'Your pharmacy is waiting for the admin to check the license. You can log in now with your mobile number to see the status.':
    'صيدليتك مستنية الأدمن يراجع الرخصة. تقدر تدخل دلوقتي برقم موبايلك وتشوف الحالة.',

  // search
  'Find a medicine': 'ابحث عن دواء', 'Medicine name, e.g. Panadol or بنادول': 'اسم الدواء، مثلاً بنادول أو Panadol', 'Near': 'قريب من',
  'My current location': 'مكاني دلوقتي', 'Search distance': 'مسافة البحث', 'All Alexandria': 'إسكندرية كلها', 'Your last searches': 'آخر حاجات دورت عليها',
  'Medicines': 'الأدوية', 'All medicines': 'كل الأدوية', 'Medicine types': 'أنواع الأدوية', 'Sort': 'ترتيب', 'Name A to Z': 'الاسم من A لـ Z',
  'Price, low to high': 'السعر من الأقل', 'Price, high to low': 'السعر من الأعلى', 'No price yet': 'لسه مفيش سعر', 'No photo yet': 'لسه مفيش صورة',
  'Rx': 'روشتة', 'Prescription needed': 'محتاج روشتة', 'No prescription needed': 'من غير روشتة', 'Active ingredient': 'المادة الفعالة',
  'Form': 'الشكل', 'Pack': 'العلبة', 'Sold by the strip': 'بيتباع بالشريط', 'No, whole pack only': 'لأ، العلبة كاملة بس',
  'Official price in Egypt': 'السعر الرسمي في مصر', 'The official price of this medicine is not listed yet.': 'السعر الرسمي للدواء ده لسه مش متسجل.',
  'Open the photo': 'افتح الصورة', 'Previous': 'السابقة', 'Next': 'التالية', 'Close': 'إغلاق', 'List': 'قائمة', 'Map': 'خريطة', 'View': 'العرض',
  'km away': 'كم', 'km': 'كم', 'Available': 'موجود', 'Few left': 'فاضل قليل', 'Stock may be outdated': 'المخزن ممكن يكون مش محدّث', 'Directions': 'الاتجاهات',
  'Report wrong stock': 'بلّغ إن المخزن غلط', 'No pharmacy in Alexandria has it now': 'مفيش صيدلية في إسكندرية عندها الدواء دلوقتي',
  'Turn on an alert and we will send you a notification when a pharmacy near you has it again. The alert stays on for 30 days.':
    'شغّل التنبيه وهنبعتلك إشعار أول ما صيدلية قريبة منك يبقى عندها الدواء. التنبيه شغال 30 يوم.',
  'Notify me when it is available': 'نبّهني لما يتوفر', 'Search all Alexandria': 'دور في إسكندرية كلها',
  'Same active ingredient and strength': 'نفس المادة الفعالة والتركيز', 'Ask your doctor before you change the medicine.': 'اسأل دكتورك قبل ما تغير الدواء.',
  'There is no other medicine with the same active ingredient and strength.': 'مفيش دواء تاني بنفس المادة الفعالة والتركيز.',
  'not available now': 'مش موجود دلوقتي', 'You are here': 'إنت هنا', 'Zoom in': 'تكبير', 'Zoom out': 'تصغير', 'Close popup': 'إغلاق',
  'Type a medicine name, then press Search.': 'اكتب اسم الدواء ودوس بحث.',

  // reserve
  'Buy a whole pack or strips?': 'عايز علبة كاملة ولا شرايط؟', 'Pack or strip': 'علبة أو شريط', 'Whole pack': 'علبة كاملة', 'Strips': 'شرايط',
  'How many packs?': 'كام علبة؟', 'How many strips?': 'كام شريط؟', 'You pay at the pharmacy:': 'هتدفع في الصيدلية:',
  'Prescription photo': 'صورة الروشتة', 'This medicine needs a prescription. Only this pharmacy can see the photo.': 'الدواء ده محتاج روشتة، والصيدلية دي بس اللي تشوف الصورة.',
  'The pharmacist accepts or rejects your request. If accepted, you get a pickup code and have 2 hours to collect it.':
    'الصيدلي بيقبل أو يرفض طلبك. لو قبل هياخد كود استلام وقدامك ساعتين تستلم.',
  'Send reservation': 'ابعت الحجز', 'Cancel': 'إلغاء', 'What was wrong?': 'إيه اللي كان غلط؟',
  'e.g. the pharmacy said it is out of stock': 'مثلاً الصيدلية قالت إنه خلص', 'Send report': 'ابعت البلاغ',

  // reservations
  'The status changes when the pharmacist decides.': 'الحالة بتتغير لما الصيدلي يقرر.', 'Refresh': 'تحديث', 'Earlier': 'قبل كده',
  'Reservation progress': 'خطوات الحجز', 'Sent': 'تم الإرسال', 'Accepted': 'تم القبول', 'Picked up': 'تم الاستلام', 'Waiting': 'مستني', 'Rejected': 'اترفض',
  'Expired': 'انتهى', 'Cancelled': 'اتلغى', 'Pickup code': 'كود الاستلام', 'Go to the pharmacy and show this code.': 'روح الصيدلية ووريهم الكود ده.',
  'Next: the pharmacist accepts or rejects, usually within a few minutes. This page updates by itself.':
    'الخطوة الجاية: الصيدلي يقبل أو يرفض، غالباً في دقايق. الصفحة دي بتتحدث لوحدها.',
  'Cancel reservation': 'إلغاء الحجز', 'Find another pharmacy': 'دور على صيدلية تانية',
  'It was not picked up within 2 hours, so it expired.': 'متستلمش خلال ساعتين فانتهى.', 'You cancelled this reservation.': 'إنت لغيت الحجز ده.',
  'No reservations yet': 'مفيش حجوزات لسه', 'Search for a medicine and press Reserve.': 'دور على دواء ودوس احجز.',
  'No open reservations.': 'مفيش حجوزات مفتوحة.', 'Your earlier reservations are below.': 'حجوزاتك القديمة تحت.',
  'Cancel this reservation?': 'تلغي الحجز ده؟',

  // notifications
  'Order updates and restock messages arrive here.': 'تحديثات الطلبات ورسايل رجوع الأدوية بتوصل هنا.', 'Restock alerts': 'تنبيهات رجوع الدواء',
  'Medicine': 'الدواء', 'Area': 'المنطقة', 'Status': 'الحالة', 'Ends': 'بينتهي', 'Turn off': 'إيقاف', 'notified': 'اتبعت الإشعار', 'ended': 'انتهى',
  'No alerts.': 'مفيش تنبيهات.', 'No messages yet.': 'مفيش رسايل لسه.',
  'When a search finds nothing, press "Notify me when it is available" and we will tell you here when a pharmacy has it.':
    'لما البحث ميلاقيش حاجة، دوس "نبّهني لما يتوفر" وهنقولك هنا أول ما صيدلية يبقى عندها الدواء.',
  'When your order is confirmed, sent out or cancelled, you get a message here.': 'لما طلبك يتأكد أو يخرج مع المندوب أو يتلغي، هتلاقي رسالة هنا.',
  'Messages the system sent to your phone.': 'الرسايل اللي السيستم بعتها لموبايلك.', 'No notifications yet': 'مفيش إشعارات لسه',
  'Reservation decisions and restock alerts will show up here.': 'قرارات الحجز وتنبيهات رجوع الأدوية هتظهر هنا.',
  'Reservation accepted': 'الحجز اتقبل', 'Reservation rejected': 'الحجز اترفض', 'Reservation expired': 'الحجز انتهى', 'New reservation': 'حجز جديد',
  'Thank you. Your reservation was picked up.': 'شكراً. الحجز اتستلم.', 'You did not pick up your reservation within 2 hours.': 'ماستلمتش الحجز خلال ساعتين.',

  // pharmacist
  'Accept or reject new reservations, then confirm the pickup when the patient comes. An accepted reservation waits 2 hours.':
    'اقبل أو ارفض الحجوزات الجديدة، وبعدين أكد الاستلام لما المريض ييجي. الحجز المقبول بيستنى ساعتين.',
  'Confirm a pickup': 'تأكيد استلام', '4-digit pickup code': 'كود الاستلام (4 أرقام)', 'Confirm pickup': 'أكد الاستلام',
  'Enter the code the patient shows you.': 'اكتب الكود اللي المريض بيوريهولك.', 'New requests': 'طلبات جديدة', 'Prescription': 'روشتة',
  'View prescription': 'شوف الروشتة', 'Accept': 'قبول', 'Reject': 'رفض', 'No new requests': 'مفيش طلبات جديدة',
  'New reservations appear here. Press Refresh to check again.': 'الحجوزات الجديدة بتظهر هنا. دوس تحديث تشوف تاني.',
  'Waiting for pickup': 'مستني الاستلام', 'Amount': 'الكمية', 'Time left': 'الوقت الباقي', 'Nothing waiting for pickup': 'مفيش حاجة مستنية الاستلام',
  'Accepted reservations stay here until the patient comes or 2 hours pass.': 'الحجوزات المقبولة بتفضل هنا لحد ما المريض ييجي أو تعدي ساعتين.',
  'Reject reservation': 'رفض الحجز', 'Reason (sent to the patient)': 'السبب (بيوصل للمريض)', 'e.g. the last pack was sold': 'مثلاً آخر علبة اتباعت',
  'Update stock': 'حدّث المخزن', 'Change the status or the quantity, then press Save on that row. Patients see the change at once.':
    'غيّر الحالة أو الكمية ودوس حفظ في نفس السطر. المرضى بيشوفوا التغيير على طول.',
  'Edit one by one': 'تعديل صنف صنف', 'Upload a file': 'رفع ملف', 'Find a medicine in your stock': 'دور على دواء في مخزنك', 'Find': 'دور',
  'All categories': 'كل الأنواع', 'Category': 'النوع', 'Quantity': 'الكمية', 'Last update': 'آخر تحديث', 'Save': 'حفظ',
  'Out of stock': 'خلص', 'Low (few left)': 'قليل (فاضل شوية)', 'Not updated in 48 h': 'متحدثش من 48 ساعة', 'never': 'أبداً',
  'Update the whole stock at once from an Excel (.xlsx) or CSV file. Every row that matches a medicine in your stock is updated.':
    'حدّث المخزن كله مرة واحدة من ملف Excel أو CSV. أي سطر يطابق دواء في مخزنك بيتحدث.',
  '1. Get the template': '١. نزّل النموذج', 'Download the Excel template': 'نزّل نموذج Excel', '2. Upload it': '٢. ارفعه',
  'Choose the filled file (.xlsx, .xls or .csv)': 'اختار الملف بعد ما تملاه (.xlsx أو .xls أو .csv)', 'Stock file': 'ملف المخزن',
  'Upload and update stock': 'ارفع وحدّث المخزن', 'rows updated': 'سطر اتحدث', 'rows not matched': 'سطر ماتطابقش',
  'It already has your medicines and their current status. Columns: trade_name, strength, status, quantity. Status is Available, Low or Out of stock.':
    'فيه أدويتك وحالتها دلوقتي. الأعمدة: trade_name و strength و status و quantity. الحالة: Available أو Low أو Out of stock.',
  'The 10 medicines that patients searched for and did not find within 3 km of your pharmacy in the last 7 days. Good ones to stock.':
    'أكتر 10 أدوية الناس دورت عليها ومالقيتهاش في حدود 3 كم من صيدليتك في آخر 7 أيام. كويس تجيبها.',
  'Rank': 'الترتيب', 'Searches not found': 'مرات البحث من غير نتيجة', 'No missing medicines near you': 'مفيش أدوية ناقصة حواليك',
  'Nobody searched for a missing medicine within 3 km in the last 7 days.': 'محدش دور على دواء ناقص في حدود 3 كم في آخر 7 أيام.',

  // admin
  'Pharmacy registrations': 'تسجيلات الصيدليات',
  'Check the license, then approve or reject. A rejection reason is sent to the pharmacist by SMS.': 'راجع الرخصة واقبل أو ارفض. سبب الرفض بيوصل للصيدلي في رسالة.',
  'License copy': 'صورة الرخصة', 'Approve': 'موافقة', 'No registration is waiting': 'مفيش تسجيلات مستنية',
  'New pharmacy registrations appear here for the license check.': 'التسجيلات الجديدة بتظهر هنا عشان تراجع الرخصة.',
  'Reject registration': 'رفض التسجيل', 'Reason (sent by SMS)': 'السبب (بيتبعت في رسالة)', 'e.g. the license copy is not clear': 'مثلاً صورة الرخصة مش واضحة',
  'Medicine catalog': 'قائمة الأدوية', 'Pharmacies can only stock medicines from this list.': 'الصيدليات تقدر تحط في مخزنها الأدوية اللي في القائمة دي بس.',
  'Add medicine': 'إضافة دواء', 'Trade name, active ingredient or Arabic name': 'الاسم التجاري أو المادة الفعالة أو الاسم العربي', 'Search the catalog': 'دور في القائمة',
  'Trade name': 'الاسم التجاري', 'Strength and form': 'التركيز والشكل', 'Price': 'السعر', 'Edit': 'تعديل', 'Yes': 'أيوه', 'No': 'لأ',
  'No medicine matches': 'مفيش دواء مطابق', 'Change the search or the category.': 'غير البحث أو النوع.', 'Edit medicine': 'تعديل الدواء',
  'Arabic name': 'الاسم العربي', 'Strength': 'التركيز', 'No category': 'من غير نوع', 'Official price (EGP)': 'السعر الرسمي (جنيه)',
  'Strips in one pack': 'عدد الشرايط في العلبة', 'Empty if it is sold as a whole pack only': 'سيبها فاضية لو بيتباع علبة كاملة بس',
  'Photos of the pack (front first, up to 6)': 'صور العلبة (الوش الأول، لحد 6)', 'Paste a photo link (https://...)': 'حط لينك صورة (https://...)',
  'Add link': 'أضف اللينك', 'Upload a photo': 'ارفع صورة', 'No photos yet.': 'مفيش صور لسه.', 'Remove': 'شيل', 'Prescription-only medicine': 'دواء بروشتة بس',
  'Wrong-stock reports': 'بلاغات المخزن الغلط', 'Confirm or dismiss. A pharmacy is hidden from search after 3 confirmed reports within 30 days.':
    'أكد البلاغ أو ارفضه. الصيدلية بتختفي من البحث بعد 3 بلاغات مؤكدة في 30 يوم.',
  'Pharmacy': 'الصيدلية', 'Patient note': 'كلام المريض', 'Confirmed (30 days)': 'المؤكد (30 يوم)', 'Confirm': 'تأكيد', 'Dismiss': 'رفض',
  'No file chosen yet': 'لسه مااخترتش ملف', 'Choose the prescription photo': 'اختار صورة الروشتة', 'Choose the stock file': 'اختار ملف المخزن',
  'Choose the license photo': 'اختار صورة الترخيص', 'Upload a photo from this computer': 'ارفع صورة من الجهاز',
  'No open reports': 'مفيش بلاغات مفتوحة', 'Reports that patients send about wrong stock appear here.': 'البلاغات اللي المرضى بيبعتوها عن المخزن الغلط بتظهر هنا.',
  'Monthly shortage report': 'تقرير النقص الشهري', 'Show': 'اعرض', 'Export PDF': 'تصدير PDF', 'Searches': 'مرات البحث', 'Not found': 'مالقوهوش',

  // errors and toasts
  'Wrong phone number or password.': 'رقم الموبايل أو كلمة السر غلط.', 'Please log in again.': 'ادخل تاني من فضلك.',
  'The phone number must be 11 digits and start with 01.': 'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01.',
  'The mobile number must be 11 digits and start with 01.': 'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01.',
  'This phone number already has an account.': 'الرقم ده عليه حساب بالفعل.', 'The password must have at least 8 characters.': 'كلمة السر لازم تكون 8 حروف على الأقل.',
  'The code is not correct.': 'الكود غلط.', 'The code is older than 5 minutes. Ask for a new code.': 'الكود عدى عليه أكتر من 5 دقايق. اطلب كود جديد.',
  'The password of a shared demo account can not be reset.': 'مينفعش تغير كلمة سر حسابات الديمو.',
  'There is no unverified account with this phone number.': 'مفيش حساب مستني تأكيد بالرقم ده.',
  'Please write the medicine name.': 'اكتب اسم الدواء من فضلك.', 'This medicine is not available in this pharmacy.': 'الدواء ده مش موجود في الصيدلية دي.',
  'You can reserve from 1 to 3 packs.': 'تقدر تحجز من 1 لـ 3 علب.', 'You can reserve from 1 to 3 strips.': 'تقدر تحجز من 1 لـ 3 شرايط.',
  'This medicine is sold as a whole pack only.': 'الدواء ده بيتباع علبة كاملة بس.', 'This medicine needs a prescription photo.': 'الدواء ده محتاج صورة روشتة.',
  'You already have an open reservation for this medicine in this pharmacy.': 'عندك حجز مفتوح للدواء ده في الصيدلية دي بالفعل.',
  'This reservation can not be cancelled.': 'الحجز ده مينفعش يتلغي.', 'This reservation is not waiting for a decision.': 'الحجز ده مش مستني قرار.',
  'Please write the reason of the rejection.': 'اكتب سبب الرفض من فضلك.', 'No accepted reservation has this pickup code.': 'مفيش حجز مقبول بالكود ده.',
  'Your pharmacy is not approved yet.': 'صيدليتك لسه متوافقش عليها.', 'You already have an alert for this medicine.': 'عندك تنبيه للدواء ده بالفعل.',
  'This medicine is already available near you.': 'الدواء ده موجود قريب منك بالفعل.', 'This alert is not active.': 'التنبيه ده مش شغال.',
  'Please upload a copy of the pharmacy license.': 'ارفع صورة رخصة الصيدلية من فضلك.', 'Please pin the pharmacy location on the map.': 'حدد مكان الصيدلية على الخريطة من فضلك.',
  'This registration is not pending any more.': 'التسجيل ده مش مستني تاني.', 'This report is not open any more.': 'البلاغ ده مقفول.',
  'This medicine is already in the catalog.': 'الدواء ده موجود في القائمة بالفعل.', 'Trade name, active ingredient and strength are required.': 'الاسم التجاري والمادة الفعالة والتركيز مطلوبين.',
  'Up to 6 photos.': 'لحد 6 صور بس.', 'The price must be more than 0.': 'السعر لازم يكون أكبر من صفر.', 'Choose a file first.': 'اختار ملف الأول.',
  'This file is not an image.': 'الملف ده مش صورة.', 'Paste a link that starts with https://': 'حط لينك يبدأ بـ https://',
  'A new code was sent to your phone.': 'اتبعت كود جديد على موبايلك.', 'Accepted. The patient got a pickup code.': 'اتقبل. المريض وصله كود الاستلام.',
  'Account created. Enter the code we sent.': 'الحساب اتعمل. اكتب الكود اللي بعتناه.', 'Alert on. You will find it under Notifications.': 'التنبيه اشتغل. هتلاقيه في الإشعارات.',
  'Alert turned off.': 'التنبيه وقف.', 'If the number is registered, a code was sent by SMS.': 'لو الرقم متسجل، اتبعت كود في رسالة.',
  'Log in as a patient to see the results.': 'ادخل كمريض عشان تشوف النتايج.', 'Password saved. You can log in now.': 'كلمة السر اتحفظت. تقدر تدخل دلوقتي.',
  'Pharmacy approved. It appears in search now.': 'الصيدلية اتوافق عليها وبتظهر في البحث دلوقتي.', 'Pickup confirmed.': 'الاستلام اتأكد.',
  'Registration rejected. The reason was sent by SMS.': 'التسجيل اترفض والسبب اتبعت في رسالة.', 'Rejected. The patient was notified.': 'اترفض والمريض وصله إشعار.',
  'Report sent. The admin will review it.': 'البلاغ اتبعت والأدمن هيراجعه.', 'Reservation cancelled.': 'الحجز اتلغى.',
  'Reservation sent. Waiting for the pharmacist.': 'الحجز اتبعت. مستني الصيدلي.', 'Saved.': 'اتحفظ.', 'Using your current location.': 'بنستخدم مكانك دلوقتي.',
  'You logged out.': 'خرجت.', 'Your browser can not give the location.': 'المتصفح مش قادر يحدد مكانك.', 'This page could not load': 'الصفحة مافتحتش',
  'Stock saved.': 'المخزن اتحفظ.', 'Choose pack or strip.': 'اختار علبة أو شريط.',


  // prescription
  'Have a prescription?': 'معاك روشتة؟',
  'Take a photo of it. We list the medicines and find the nearest pharmacy that has all of them.': 'صوّرها، وإحنا نطلّع الأدوية اللي فيها ونلاقيلك أقرب صيدلية عندها كله.',
  'Order a prescription': 'اطلب روشتة', 'Steps': 'الخطوات', 'Photo': 'الصورة', 'Check the list': 'راجع الليستة',
  'Take a photo of the prescription. We list the medicines on it, then find the nearest pharmacy that has all of them.':
    'صوّر الروشتة، وإحنا نطلّع الأدوية اللي فيها، وبعدين نلاقيلك أقرب صيدلية عندها كله.',
  'Choose or take a photo': 'اختار صورة أو صوّر', 'The writing must be clear. The photo is only used to read the medicines.': 'لازم الكتابة تكون واضحة. الصورة بتستخدم بس عشان نقرا الأدوية.',
  'Read the prescription': 'اقرا الروشتة', 'Add the medicines by hand': 'ضيف الأدوية بنفسك', 'Reading the prescription…': 'بنقرا الروشتة…',
  'Reading takes up to a minute. You check the list before anything is sent to a pharmacy.': 'القراية بتاخد لحد دقيقة. هتراجع الليستة قبل ما أي حاجة توصل لصيدلية.',
  'This photo does not look like a prescription. Try a clearer photo, or add the medicines by hand.': 'الصورة دي مش شكلها روشتة. جرب صورة أوضح، أو ضيف الأدوية بنفسك.',
  'No medicine was found on the photo. Add them by hand.': 'مالقيناش أدوية في الصورة. ضيفها بنفسك.',
  'Medicines on the prescription': 'الأدوية اللي في الروشتة', 'Your prescription': 'الروشتة بتاعتك',
  'Check each line against the paper before you continue. You can change the amount, or remove a line.': 'راجع كل سطر على الورقة قبل ما تكمل. تقدر تغير الكمية أو تشيل سطر.',
  'No medicines yet. Add them below.': 'مفيش أدوية لسه. ضيفها تحت.', 'Add a medicine, e.g. Concor': 'ضيف دواء، مثلاً Concor',
  'Not in our list': 'مش في قايمتنا', 'On the prescription:': 'في الروشتة:', 'Check this one: the handwriting was not clear.': 'راجع ده: الخط مكانش واضح.',
  'Search our list for the right medicine': 'دور في القايمة على الدواء الصح', 'Try again': 'جرب تاني', 'Active ingredient:': 'المادة الفعالة:', 'Same active ingredient in our list:': 'نفس المادة الفعالة عندنا:', 'No medicine in our list has the same active ingredient. Ask the pharmacist or the doctor for another one.': 'مفيش دواء عندنا بنفس المادة الفعالة. اسأل الصيدلي أو الدكتور على بديل.',
  'It is not on the official list of medicines sold in Egypt, so no pharmacy on Mawjood lists it, in Alexandria, Cairo or the other governorates. No medicine in our list has the same active ingredient. Ask the pharmacist or the doctor for another one.': 'ده مش موجود في القايمة الرسمية للأدوية اللي بتتباع في مصر، فمفيش صيدلية على موجود منزلاه، لا في إسكندرية ولا القاهرة ولا المحافظات التانية. ومفيش دواء عندنا بنفس المادة الفعالة. اسأل الصيدلي أو الدكتور على بديل.', 'Looking for it on the web: name, price and pack photo…': 'بندور عليه على النت: الاسم والسعر وصورة العلبة…',
  'We could not find it on the web. Search our list for the right medicine.': 'ملقيناهوش على النت. دور في القايمة على الدواء الصح.', 'Pack': 'علبة', 'Strip': 'شريط',
  'Find the pharmacies': 'لاقيلي الصيدليات', 'Use another photo': 'استخدم صورة تانية', 'Add a photo of the prescription': 'ضيف صورة الروشتة',
  'This medicine is already on the list.': 'الدواء ده موجود في الليستة بالفعل.', 'Other pharmacies with everything': 'صيدليات تانية عندها كله',
  'No single pharmacy has all of them. You can get them from': 'مفيش صيدلية واحدة عندها كله. تقدر تجيبهم من',
  'Not found': 'مش موجود',
  'The photo is sent to Google Gemini only to read the medicines, and Mawjood does not save it. You can cover your name on the paper before you take the photo.':
    'الصورة بتتبعت لـ Google Gemini بس عشان يقرا الأدوية، وموجود مش بيحفظها. تقدر تغطي اسمك على الورقة قبل ما تصوّر.', 'We will show you medicines with the same active ingredient and strength.': 'هنوريك أدوية بنفس المادة الفعالة والتركيز.', 'Not on the market now': 'مش موجود في السوق دلوقتي', 'Same active ingredient and strength:': 'نفس المادة الفعالة والتركيز:',
  'Nearest:': 'الأقرب:', 'Use this instead': 'استخدم ده بداله', 'Ask your doctor or pharmacist before you change the medicine.': 'اسأل دكتورك أو الصيدلي قبل ما تغير الدواء.',
  'Change the list': 'عدّل الليستة', 'Nothing to show.': 'مفيش حاجة.', 'Total at the pharmacy:': 'الإجمالي في الصيدلية:', 'Reserve it here': 'احجزه هنا',
  'Some of these medicines need a prescription. Add a photo of the prescription first.': 'فيه أدوية هنا محتاجة روشتة. ضيف صورة الروشتة الأول.',
  'Changed. Here are the pharmacies again.': 'اتغير. دي الصيدليات تاني.', 'No connection. Check the internet and try again.': 'مفيش نت. اتأكد من الاتصال وجرب تاني.',
  'You can read up to 20 prescriptions a day. Add the medicines by hand instead.': 'تقدر تقرا لحد 20 روشتة في اليوم. ضيف الأدوية بنفسك.',
  'Add at least one medicine.': 'ضيف دواء واحد على الأقل.', 'A prescription can have up to 15 medicines.': 'الروشتة ممكن يكون فيها لحد 15 دواء بس.',
  'The prescription reader is busy right now. Try again in a minute, or add the medicines by hand.': 'قارئ الروشتات مشغول دلوقتي. جرب كمان دقيقة، أو ضيف الأدوية بنفسك.',
  'The prescription reader is not set up yet. Add the medicines by hand.': 'قارئ الروشتات لسه مش متظبط. ضيف الأدوية بنفسك.',
  'The photo is too big.': 'الصورة كبيرة أوي.', 'The prescription could not be read.': 'مقدرناش نقرا الروشتة.',
  // exact location
  'You are here:': 'إنت هنا:', 'See it on the map': 'شوفه على الخريطة', 'Your location': 'مكانك',
  'If the pin is not exactly where you are, drag it to the right place.': 'لو الدبوس مش في مكانك بالظبط، اسحبه للمكان الصح.', 'Use this place': 'استخدم المكان ده',


  // orders: instant, pickup or delivery
  'Confirmed': 'تم التأكيد', 'On the way': 'في الطريق', 'Delivered': 'تم التوصيل', 'Pickup': 'استلام', 'Delivery': 'توصيل',
  'Order progress': 'خطوات الطلب', 'Pick up': 'استلام من الصيدلية', 'How do you want to get it?': 'عايز تستلمه إزاي؟',
  'Show your code at the pharmacy within 2 hours.': 'وري الكود في الصيدلية خلال ساعتين.', 'This pharmacy does not deliver.': 'الصيدلية دي مش بتوصّل.',
  'Delivery address': 'عنوان التوصيل', 'Street, building, floor, flat, a landmark': 'الشارع، العمارة، الدور، الشقة، علامة مميزة',
  'The delivery person calls your phone number when they arrive.': 'المندوب هيكلمك على رقمك لما يوصل.',
  'This medicine needs a prescription. Only this pharmacy can see the photo. Keep the paper prescription: the pharmacist checks it before giving you the medicine.':
    'الدواء ده محتاج روشتة، والصيدلية دي بس اللي تشوف الصورة. خلي الروشتة الورق معاك: الصيدلي بيراجعها قبل ما يديك الدواء.',
  'Confirm order': 'أكّد الطلب', 'Your order is confirmed at once and you get a code. No waiting for the pharmacist.': 'طلبك بيتأكد على طول وبياخد كود. مفيش انتظار للصيدلي.',
  'Less': 'أقل', 'More': 'أكتر', 'Write how many you need.': 'اكتب العدد اللي محتاجه.', 'Write the delivery address.': 'اكتب عنوان التوصيل.',
  'Total': 'الإجمالي', 'Total:': 'الإجمالي:', 'Delivery code': 'كود التوصيل', 'On the way to you': 'في الطريق ليك', 'The pharmacy is preparing your order': 'الصيدلية بتجهز طلبك',
  'Go to the pharmacy and show this code.': 'روح الصيدلية ووريهم الكود ده.', 'Call the pharmacy': 'كلّم الصيدلية',
  'The pharmacy is confirming your order. This page updates by itself.': 'الصيدلية بتأكد طلبك. الصفحة دي بتتحدث لوحدها.',
  'You cancelled this order.': 'إنت لغيت الطلب ده.', 'Cancel order': 'إلغاء الطلب', 'Your orders, their codes and where they are now.': 'طلباتك وأكوادها ووصلت لفين.',
  'No open orders.': 'مفيش طلبات مفتوحة.', 'Your earlier orders are below.': 'طلباتك القديمة تحت.', 'Cancel this order?': 'تلغي الطلب ده؟', 'Order cancelled.': 'الطلب اتلغى.',
  'Your order was delivered.': 'طلبك وصل.', 'Order confirmed': 'الطلب اتأكد', 'Order cancelled': 'الطلب اتلغى', 'New order': 'طلب جديد',
  'Thank you. Your order was delivered.': 'شكراً. طلبك وصل.', 'How do you want to get the medicines?': 'عايز تستلم الأدوية إزاي؟',
  'Pay cash at the door. Give the code to the delivery person.': 'ادفع كاش عند الباب، وادّي الكود للمندوب.', 'You can pick it up.': 'تقدر تستلمه من الصيدلية.',
  'Pickup or delivery': 'استلام أو توصيل', 'Orders': 'الطلبات', 'Enter the code': 'اكتب الكود', 'Confirm': 'تأكيد', '4-digit code': 'الكود (4 أرقام)',
  'The code the patient shows you at the counter or gives the delivery person.': 'الكود اللي المريض بيوريه لك في الصيدلية أو بيديه للمندوب.',
  'Orders come in confirmed. Prepare them, send deliveries out, and enter the patient\'s code when they get the medicine.':
    'الطلبات بتوصل متأكدة. جهّزها، وابعت التوصيلات، واكتب كود المريض لما يستلم الدواء.',
  'Older requests': 'طلبات قديمة', 'Deliveries': 'التوصيلات', 'No deliveries now': 'مفيش توصيلات دلوقتي', 'Delivery orders appear here with the address.': 'طلبات التوصيل بتظهر هنا بالعنوان.',
  'Pickups': 'الاستلام من الصيدلية', 'Pickup orders stay here until the patient comes or 2 hours pass.': 'طلبات الاستلام بتفضل هنا لحد ما المريض ييجي أو تعدي ساعتين.',
  'Send out for delivery': 'ابعته مع المندوب', 'Sent out. The patient was told it is on the way.': 'اتبعت. المريض عرف إنه في الطريق.',
  'Confirmed. The patient got a code.': 'اتأكد. المريض وصله كود.', 'Order cancelled. The patient was notified.': 'الطلب اتلغى والمريض وصله إشعار.',
  'Delivery confirmed.': 'التوصيل اتأكد.', 'Back': 'رجوع', 'Prescription': 'روشتة', 'Cancel': 'إلغاء',
  'No open order has this code.': 'مفيش طلب مفتوح بالكود ده.', 'This order can not be cancelled.': 'الطلب ده مينفعش يتلغي.', 'Please write the reason.': 'اكتب السبب من فضلك.',
  'This order is not waiting to be sent.': 'الطلب ده مش مستني يتبعت.', 'Choose pickup or delivery.': 'اختار استلام أو توصيل.',
  'You already have an open order for this medicine in this pharmacy.': 'عندك طلب مفتوح للدواء ده في الصيدلية دي بالفعل.',
  'This place is outside Alexandria.': 'المكان ده برة إسكندرية.', 'Finding your location…': 'بنحدد مكانك…',
  'Finding the route…': 'بنجيب الطريق…', 'Open in Google Maps': 'افتح في Google Maps', 'Close': 'إغلاق',
  'The route could not be drawn. The pin shows where the pharmacy is.': 'مقدرناش نرسم الطريق. الدبوس بيوريك مكان الصيدلية.',
  'Directions': 'الاتجاهات', 'Searching from': 'بندور من', 'Cancelled by the pharmacy': 'الصيدلية لغته', 'Delivered ': 'تم التوصيل',

  // data: forms, categories, statuses, districts
  'Tablets': 'أقراص', 'Capsules': 'كبسولات', 'Effervescent': 'فوار', 'Syrup': 'شراب', 'Suspension': 'معلق', 'Drops': 'نقط', 'Sachet': 'أكياس',
  'Vial': 'فيال', 'Ampoule': 'أمبول', 'Syringe': 'سرنجة', 'Pen': 'قلم', 'Inhaler': 'بخاخة', 'Nebuliser': 'جلسات', 'Nasal spray': 'بخاخ أنف',
  'Eye drops': 'نقط عين', 'Ear drops': 'نقط ودن', 'Cream': 'كريم', 'Ointment': 'مرهم', 'Gel': 'جل', 'Oral gel': 'جل للفم', 'Solution': 'محلول',
  'Pain and fever': 'مسكنات وخافض حرارة', 'Antibiotics': 'مضادات حيوية', 'Fungal, viral and worm infections': 'فطريات وفيروسات وديدان',
  'Diabetes': 'سكر', 'Heart and blood pressure': 'قلب وضغط', 'Blood thinners and circulation': 'سيولة ودورة دموية', 'Cholesterol': 'كوليسترول',
  'Stomach and digestion': 'معدة وهضم', 'Allergy': 'حساسية', 'Chest, cough and cold': 'صدر وكحة وبرد', 'Thyroid': 'غدة درقية',
  'Nerves and epilepsy': 'أعصاب وصرع', 'Mental health': 'صحة نفسية', 'Vitamins and supplements': 'فيتامينات ومكملات', 'Skin': 'جلدية',
  'Eye and ear': 'عين وودن', "Women's health": 'صحة المرأة', 'Urology and men': 'مسالك وصحة الرجل', 'Bones and joints': 'عظام ومفاصل',
  'available': 'موجود', 'low': 'قليل', 'out': 'خلص', 'Low': 'قليل', 'Out': 'خلص', 'Pending': 'مستني', 'Approved': 'اتوافق', 'Active': 'شغال', 'Hidden': 'مخفي',
  'Abu Qir': 'أبو قير', 'Montaza': 'المنتزه', 'Mandara': 'المندرة', 'Miami': 'ميامي', 'Sidi Bishr': 'سيدي بشر', 'Louran': 'لوران', 'Gleem': 'جليم',
  'Stanley': 'ستانلي', 'Roushdy': 'رشدي', 'Kafr Abdo': 'كفر عبده', 'Sidi Gaber': 'سيدي جابر', 'Cleopatra': 'كليوباترا', 'Smouha': 'سموحة',
  'Ibrahimia': 'الإبراهيمية', 'Raml Station': 'محطة الرمل', 'Mansheya': 'المنشية', 'Bahary': 'بحري', 'Moharam Bek': 'محرم بك', 'Dekheila': 'الدخيلة',
  'Agami': 'العجمي', 'Hanoville': 'الهانوفيل',
  'Pharmacy approved': 'الصيدلية اتوافق عليها',
  'Registration rejected': 'التسجيل اترفض',
  'Your registration': 'تسجيل صيدليتك',
  'Your details and the license photo reached Mawjood.': 'بياناتك وصورة الرخصة وصلت لموجود.',
  'The admin checks the license': 'الأدمن بيراجع الرخصة',
  'This page opens by itself when the admin approves. You also get an SMS.': 'الصفحة دي هتفتح لوحدها أول ما الأدمن يوافق، وهيوصلك SMS كمان.',
  'Your pharmacy is live': 'صيدليتك بقت شغالة',
  'Then you can update your stock and receive orders.': 'وقتها تقدر تحدّث المخزن وتستقبل الطلبات.',
  'Fix the problem and register again, or contact the admin.': 'صلّح المشكلة وسجّل تاني، أو كلّم الأدمن.',
  'Your pharmacy was approved. Patients can find it now.': 'صيدليتك اتوافق عليها. المرضى يقدروا يلاقوها دلوقتي.',
  'Your pharmacy is waiting for the admin to approve it.': 'صيدليتك مستنية موافقة الأدمن.',
  'See your registration': 'شوف حالة التسجيل',
  'Your pharmacy is waiting for the admin to check the license. It does not appear in search yet.': 'صيدليتك مستنية الأدمن يراجع الرخصة. لسه مش بتظهر في البحث.',
  'Your registration was rejected. Reason:': 'تسجيلك اترفض. السبب:',
  'Your pharmacy is hidden from search after 3 confirmed wrong-stock reports. Please contact the admin.': 'صيدليتك اتخفت من البحث بعد 3 بلاغات مخزن غلط متأكدة. كلّم الأدمن.',
  'Alexandria': 'الإسكندرية',
  'Cairo': 'القاهرة',
  'Giza': 'الجيزة',
  'Beheira': 'البحيرة',
  'Kafr El Sheikh': 'كفر الشيخ',
  'Gharbia': 'الغربية',
  'Menoufia': 'المنوفية',
  'Dakahlia': 'الدقهلية',
  'Matrouh': 'مطروح',
  'El Marg': 'المرج',
  'Ain Shams': 'عين شمس',
  'Shubra': 'شبرا',
  'Heliopolis': 'مصر الجديدة',
  'Abbassia': 'العباسية',
  'Zamalek': 'الزمالك',
  'Nasr City': 'مدينة نصر',
  'Downtown': 'وسط البلد',
  'Garden City': 'جاردن سيتي',
  'Sayeda Zeinab': 'السيدة زينب',
  'New Cairo': 'القاهرة الجديدة',
  'Mokattam': 'المقطم',
  'Old Cairo': 'مصر القديمة',
  'Maadi': 'المعادي',
  'Helwan': 'حلوان',
  'Dokki': 'الدقي',
  'Haram': 'الهرم',
  'Damanhour': 'دمنهور',
  'Tanta': 'طنطا',
  'Shebin El Kom': 'شبين الكوم',
  'Mansoura': 'المنصورة',
  'Marsa Matrouh': 'مرسى مطروح',
  'All Cairo': 'القاهرة كلها',
  'All the city': 'المدينة كلها',
  'Anywhere in Egypt': 'في أي حتة في مصر',
  'Which pharmacy near you has your medicine right now?': 'أنهي صيدلية قريبة منك عندها الدواء بتاعك دلوقتي؟',
  'Search once and see every pharmacy in Alexandria or Cairo that has it. Not in your city? We look in the nearest cities and ship it to you. Order a pack or single strips and get a code at once: pick it up, or get it delivered.': 'دور مرة واحدة وشوف كل صيدلية في إسكندرية أو القاهرة عندها الدواء. مش موجود في مدينتك؟ بندور عليه في أقرب المدن ونشحنهولك. اطلب علبة أو شرايط وخد كود على طول: استلمه بنفسك أو يوصلك.',
  'Mawjood searches the pharmacies of your city and shows the nearest first, then the nearest cities around it.': 'موجود بيدور في صيدليات مدينتك ويوريك الأقرب الأول، وبعدين أقرب المدن حواليها.',
  'Alexandria, east to west along the coast': 'إسكندرية، من الشرق للغرب على البحر',
  'Your district': 'منطقتك',
  'The admin checks the license first. After that, your pharmacy appears in the search of your city.': 'الأدمن بيراجع الترخيص الأول. بعدها صيدليتك تظهر في البحث في مدينتك.',
  'Pharmacies can not get it at the moment.': 'الصيدليات مش قادرة تجيبه دلوقتي.',
  'Here is what a pharmacist would tell you: first a medicine with the same active ingredient near you, then the same medicine in other cities.': 'ده اللي الصيدلي هيقولهولك: الأول دواء بنفس المادة الفعالة قريب منك، وبعدين نفس الدواء في مدن تانية.',
  "The pharmacist's suggestion": 'اقتراح الصيدلي',
  'Nearest first. A pharmacy in another city ships it to you.': 'الأقرب الأول. الصيدلية اللي في مدينة تانية بتشحنهولك.',
  'Order with shipping': 'اطلبه بالشحن',
  'Shipping': 'الشحن',
  'Shipped': 'اتشحن',
  'Shipping to you': 'شحن لحد عندك',
  'Hand to the courier': 'سلّمه لشركة الشحن',
  'Not near you now, but here is where they are.': 'مش قريب منك دلوقتي، بس دي أماكنه.',
  'Not near you now.': 'مش قريب منك دلوقتي.',
  'Same active ingredient, another strength': 'نفس المادة الفعالة بتركيز تاني',
  'A different strength changes the dose. Use one only if your doctor says so.': 'التركيز المختلف بيغير الجرعة. استخدمه بس لو دكتورك قال كده.',
  'Tell me when it is back': 'بلغني لما يرجع',
  'We send you a notification when a pharmacy has it again. The alert stays on for 30 days.': 'هنبعتلك إشعار لما صيدلية يبقى عندها تاني. التنبيه شغال 30 يوم.',
  'Your address (for the medicines shipped from other cities)': 'عنوانك (للأدوية اللي هتتشحن من مدن تانية)',
  'Not found anywhere now': 'مش موجود في أي حتة دلوقتي',
  "The pharmacist's suggestion: the same active ingredient and strength near you": 'اقتراح الصيدلي: نفس المادة الفعالة والتركيز قريب منك',
  'Or the same medicine from another city': 'أو نفس الدواء من مدينة تانية',
  'The same medicine in other cities, nearest first': 'نفس الدواء في مدن تانية، الأقرب الأول',
  'Shipped to you from other cities': 'يتشحنلك من مدن تانية',
  'No pharmacy in Egypt on Mawjood has it now': 'مفيش صيدلية على موجود في مصر عندها الدواء دلوقتي',
  'We turned on an alert: you get a notification when any pharmacy on Mawjood has it.': 'شغلنالك تنبيه: هيوصلك إشعار أول ما أي صيدلية على موجود يبقى عندها.',
  'Write your address first.': 'اكتب عنوانك الأول.',
  'New accounts and password reset are not available yet, because Mawjood can not send emails at the moment.': 'إنشاء الحسابات وتغيير كلمة السر لسه مش متاحين، لأن موجود مش قادر يبعت إيميلات دلوقتي.',
  'Email': 'الإيميل',
  'Code from the email': 'الكود اللي في الإيميل',
  'Check your email': 'شوف الإيميل بتاعك',
  'We send a 6-digit code to your email to open the account. Your district is where the search starts; you can change it at any time.': 'هنبعتلك كود من 6 أرقام على الإيميل عشان نفتح الحساب. منطقتك هي اللي البحث بيبدأ منها، وتقدر تغيّرها في أي وقت.',
  'For the code now, and if you forget your password.': 'عشان الكود دلوقتي، ولو نسيت كلمة السر.',
  'We sent a 6-digit code to the email of this account. It works for 5 minutes.': 'بعتنا كود من 6 أرقام على إيميل الحساب ده. الكود شغال 5 دقايق.',
  'Not there after a minute? Look in the spam folder too.': 'ماوصلش بعد دقيقة؟ بص في الـ Spam كمان.',
  'Wrong email?': 'الإيميل غلط؟',
  'Register again with the same phone': 'سجّل تاني بنفس الموبايل',
  'A new code was sent to your email.': 'اتبعت كود جديد على الإيميل.',
  'We send a 6-digit code to the email of your account. Then you choose a new password.': 'هنبعت كود من 6 أرقام على إيميل حسابك، وبعدها تختار كلمة سر جديدة.',
  'Send the code': 'ابعت الكود',
  'If this number has an account with an email, the code was sent to it.': 'لو الرقم ده ليه حساب بإيميل، الكود اتبعت عليه.',
  'Add your email': 'ضيف الإيميل بتاعك',
  'Mawjood now sends its codes by email. With a confirmed email, only you can reset the password of this account.': 'موجود بقى بيبعت الأكواد على الإيميل. لما تأكد إيميلك، محدش غيرك يقدر يغيّر كلمة سر الحساب.',
  'We sent a code to this email.': 'بعتنا كود على الإيميل ده.',
  'Confirm email': 'أكّد الإيميل',
  'Your email is confirmed.': 'الإيميل اتأكد.',
  'Continue without email for now': 'كمّل من غير إيميل دلوقتي',
  'Only for the shared demo numbers. Real accounts get their codes by email.': 'لأرقام الديمو المشتركة بس. الحسابات الحقيقية بتوصلها الأكواد على الإيميل.',
  'Check the license, then approve or reject. The pharmacist sees the reason of a rejection after logging in.': 'راجع الرخصة واقبل أو ارفض. الصيدلي بيشوف سبب الرفض لما يدخل حسابه.',
  'Reason (the pharmacist sees it)': 'السبب (الصيدلي هيشوفه)',
  'Registration rejected. The pharmacist sees the reason.': 'التسجيل اترفض والصيدلي هيشوف السبب.',
  'This page opens by itself when the admin approves.': 'الصفحة دي هتفتح لوحدها أول ما الأدمن يوافق.',
  'Write a correct email address.': 'اكتب إيميل صحيح.',
  'This number is kept for the demo. Use your own phone number.': 'الرقم ده محجوز للديمو. استخدم رقمك إنت.',
  'A shared demo account needs no email.': 'حساب الديمو المشترك مش محتاج إيميل.',
  'Please write the code we sent to your email first.': 'اكتب الكود اللي بعتناه على الإيميل الأول.',
  'The email could not be sent. Check the address and try again in a minute.': 'الإيميل ماتبعتش. راجع العنوان وجرب تاني بعد دقيقة.',
  'This did not work. Try again in a minute.': 'ماظبطش. جرب تاني بعد دقيقة.',
  'Unknown status.': 'حالة مش معروفة.',
  'Choose pickup, delivery or shipping.': 'اختار استلام أو توصيل أو شحن.',
  'This pharmacy is in your city. Choose pickup or delivery.': 'الصيدلية دي في مدينتك. اختار استلام أو توصيل.',
  'Write the address to ship to.': 'اكتب عنوان الشحن.',
  'Wrong password 5 times. The account is locked for 15 minutes.': 'كلمة السر غلط 5 مرات. الحساب اتقفل 15 دقيقة.',
  'Strips in a pack must be from 2 to 20, or empty.': 'عدد الشرايط في العلبة لازم من 2 لـ 20، أو سيبه فاضي.',
  'Write your name.': 'اكتب اسمك.',
  'Unknown lookup.': 'بحث مش معروف.',
  'Too many codes for this account today. Try again later.': 'طلبت أكواد كتير النهارده. جرب تاني بعدين.',
  'Wrong code 5 times. Ask for a new code.': 'الكود غلط 5 مرات. اطلب كود جديد.',
  'We send a code to your email, then the admin checks the license. After that, your pharmacy appears in the search of your city.': 'هنبعتلك كود على الإيميل، وبعدها الأدمن يراجع الرخصة. بعد كده صيدليتك بتظهر في البحث في مدينتك.',
  'One more step: enter the code we sent. Then the admin checks the license.': 'فاضل خطوة: اكتب الكود اللي بعتناه، وبعدها الأدمن يراجع الرخصة.',
  'Write the name of the pharmacy and its address.': 'اكتب اسم الصيدلية وعنوانها.',
  'You can send up to 10 reports a day.': 'تقدر تبعت لحد 10 بلاغات في اليوم.',
  'You already reported this. The admin is checking it.': 'إنت بلّغت عن ده قبل كده، والأدمن بيراجعه.',
  'The Excel reader could not load. Check the internet and try again.': 'قارئ الإكسيل ماحملش. راجع النت وجرب تاني.',
  'Only single strips are left here.': 'فاضل هنا شرايط مفردة بس.',
  'Choose your place first, so we can check the distance.': 'حدد مكانك الأول عشان نحسب المسافة.',
  'You have 20 open orders. Finish or cancel one first.': 'عندك 20 طلب مفتوح. خلّص أو الغي واحد الأول.',
  'This pharmacy has too many open orders now. Try again later.': 'الصيدلية دي عندها طلبات كتير دلوقتي. جرب تاني بعدين.',
  'Write how many you have, or choose Out of stock.': 'اكتب عندك كام، أو اختار «خلص».',
  'Cash to take': 'هتاخد كاش',
  'The medicine is still here: put it back in the stock': 'الدواء لسه موجود: رجّعه للمخزن',
  'Write what is free to sell, then press Save on that row. Medicines held for open orders are already taken out: do not count them again.': 'اكتب المتاح للبيع واضغط «احفظ» في السطر. المحجوز للطلبات المفتوحة متشال لوحده، ماتعدّوش تاني.',
  'Free to sell': 'المتاح للبيع',
  'packs': 'علبة',
  'strips': 'شريط',
  'Held for orders': 'محجوز لطلبات',
  'Quantity is whole packs. Strips is the single strips of opened packs, and can stay empty. Do not count what is held for open orders.': 'quantity هي العلب الكاملة، و strips هي الشرايط المفردة من علب مفتوحة وممكن تسيبها فاضية. ماتعدّش المحجوز للطلبات المفتوحة.',
  'These rows were not saved. Write Available or Low with a quantity above 0, or Out of stock:': 'السطور دي ماتحفظتش. اكتب Available أو Low مع كمية أكبر من صفر، أو Out of stock:',
  'New order code': 'كود جديد لطلبك',
  'It already has your medicines and their current status.': 'فيه أدويتك وحالتها دلوقتي.',
  'Columns:': 'الأعمدة:',
  'Status is Available, Low or Out of stock.': 'status تكون Available أو Low أو Out of stock.',
  'This place is outside Egypt.': 'المكان ده بره مصر.',
  'Order ended': 'الطلب انتهى',
  'Send it within 1 hour, or the order ends.': 'ابعته خلال ساعة، وإلا الطلب هينتهي.',
  'This order is late. Call the patient, then enter the code or cancel the order.': 'الطلب ده متأخر. كلّم المريض، وبعدها اكتب الكود أو الغي الطلب.',
  'It was not picked up in time, so it expired.': 'ماتستلمش في الوقت، فالطلب انتهى.',
  'The pharmacy did not send it in time, so the order ended. You paid nothing.': 'الصيدلية مابعتتوش في الوقت، فالطلب انتهى. مادفعتش حاجة.',
  'Late orders': 'طلبات متأخرة',
  'They left the pharmacy but nobody confirmed that they arrived. Call both sides, then the pharmacist closes the order.': 'خرجت من الصيدلية ومحدش أكد إنها وصلت. كلّم الطرفين، وبعدها الصيدلي يقفل الطلب.',
  'No late orders': 'مفيش طلبات متأخرة',
  'Deliveries appear here after 3 days, shipments 5 days after their date.': 'التوصيل بيظهر هنا بعد 3 أيام، والشحن بعد ميعاده بـ 5 أيام.',
  'Write the opening times of the pharmacy.': 'اكتب مواعيد الصيدلية.',
  'The pharmacy must open at least one day a week.': 'لازم الصيدلية تفتح يوم واحد على الأقل في الأسبوع.',
  'No pharmacy is linked to this account.': 'مفيش صيدلية على الحساب ده.',
  'This registration is not rejected, so it can not be sent again.': 'الطلب ده مش مرفوض، فمش محتاج يتبعت تاني.',
  'You did not pick up your reservation in time.': 'ماستلمتش الحجز في الوقت.',
  'Opening times': 'مواعيد العمل',
  'Open 24 hours': 'فاتحة 24 ساعة',
  'From': 'من',
  'To': 'لحد',
  'A time after midnight is fine, for example 9:00 AM to 2:00 AM.': 'عادي لو بتقفل بعد نص الليل، مثلاً من 9 الصبح لـ 2 بالليل.',
  'Days off (press the days when the pharmacy is closed)': 'أيام الإجازة (اضغط على الأيام اللي الصيدلية مقفولة فيها)',
  'Saturday': 'السبت',
  'Sunday': 'الأحد',
  'Monday': 'الاتنين',
  'Tuesday': 'التلات',
  'Wednesday': 'الأربع',
  'Thursday': 'الخميس',
  'Friday': 'الجمعة',
  'Open now': 'مفتوحة دلوقتي',
  'If you pick it up yourself, your 2 hours start then.': 'لو هتستلم بنفسك، الساعتين بيبدأوا وقتها.',
  'The rest of your 2 hours continue when it opens again.': 'والباقي من الساعتين بيكمّل لما تفتح تاني.',
  'Correct the details, then send them again from this account.': 'صلّح البيانات وابعتها تاني من نفس الحساب.',
  'Correct and send again': 'صلّح وابعت تاني',
  'Pickup orders stay here until the patient comes or 2 opening hours pass.': 'طلبات الاستلام بتفضل هنا لحد ما المريض ييجي أو تعدي ساعتين من وقت العمل.',
  'Correct your registration': 'صلّح طلب التسجيل',
  'Change what is wrong, then send it to the admin again.': 'غيّر الغلط وابعته للأدمن تاني.',
  'Reason of the rejection:': 'سبب الرفض:',
  'Leave it empty to keep the photo you sent before.': 'سيبها فاضية لو الصورة القديمة مظبوطة.',
  'Send again': 'ابعت تاني',
  'Sent again. The admin checks it now.': 'اتبعت تاني. الأدمن هيراجعه.',
  'My pharmacy': 'صيدليتي',
  'Patients see if you are open now, and the 2 hours of a pickup count only while you are open.': 'المريض بيشوف إنت فاتح ولا لأ، وساعتين الاستلام بيتحسبوا وإنت فاتح بس.',
  'Save the times': 'احفظ المواعيد',
  'Saved. Patients see the new times now.': 'اتحفظ. المرضى شايفين المواعيد الجديدة.',
  'Sent again after a rejection. The reason was:': 'اتبعت تاني بعد رفض. السبب كان:',
  'Our team is still checking this medicine, so it can not be ordered yet.': 'فريقنا لسه بيراجع الدواء ده، فمش ممكن يتطلب دلوقتي.',
  'You can call the pharmacy, and we suggest other medicines only after the check.': 'تقدر تكلّم الصيدلية، والبدايل بنقترحها بعد المراجعة بس.',
  'We tell you when a pharmacy has it and our team has checked it.': 'هنقولك لما صيدلية يبقى عندها الدواء وفريقنا يكون راجعه.',
  'New in Mawjood, not checked yet': 'جديد على موجود ولسه ماتراجعش',
  'You can not see this photo, or it was deleted.': 'مش مسموح لك تشوف الصورة دي، أو اتمسحت.',
  'You can send up to 30 photos a day.': 'تقدر تبعت 30 صورة في اليوم بس.',
  'Choose a clear photo (JPG, PNG or WebP, up to 3 MB).': 'اختار صورة واضحة (JPG أو PNG أو WebP، لحد 3 ميجا).',
  'The photo could not be saved. Try again in a minute.': 'الصورة ماتحفظتش. جرّب تاني بعد دقيقة.',
  'Photos do not work at the moment. Try again in a minute.': 'الصور مش شغالة دلوقتي. جرّب تاني بعد دقيقة.',
  'Loading the photo…': 'بنفتح الصورة…',
  'There is no license photo.': 'مفيش صورة ترخيص.',
  'Unknown action.': 'طلب مش معروف.',
  // new words go above this line
};

const MON = { Jan: 'يناير', Feb: 'فبراير', Mar: 'مارس', Apr: 'أبريل', May: 'مايو', Jun: 'يونيو', Jul: 'يوليو', Aug: 'أغسطس', Sep: 'سبتمبر', Oct: 'أكتوبر', Nov: 'نوفمبر', Dec: 'ديسمبر' };
const dateAr = s => s.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, m => MON[m]);
const tr = s => (s in D ? D[s] : s);
// "Friday 2:00 AM" -> "الجمعة 2:00 ص"
const clockAr = s => s.replace(/\b(Satur|Sun|Mon|Tues|Wednes|Thurs|Fri)day\b/g, d => D[d]).replace(/ AM\b/g, ' ص').replace(/ PM\b/g, ' م');
const unit = (n, u) => { const k = Number(n), strip = u.startsWith('strip');
  if (k === 1) return strip ? 'شريط' : 'علبة';
  if (k === 2) return strip ? 'شريطين' : 'علبتين';
  return k <= 10 ? `${n} ${strip ? 'شرايط' : 'علب'}` : `${n} ${strip ? 'شريط' : 'علبة'}`; };
const ago = s => s.replace(/^(\d+) min ago$/, '$1 دقيقة').replace(/^(\d+) h ago$/, '$1 ساعة').replace(/^(\d+) days ago$/, '$1 يوم');
const agoFull = s => { const a = ago(s); return a === s ? null : `من ${a}`; };

// [regex, (match) => Arabic]
const P = [
  [/^(.+), ([^,]+)\. (Orders come in confirmed\. .+)$/, m => (D[m[3]] ? `${m[1]}، ${tr(m[2])}. ${D[m[3]]}` : null)],
  [/^No pharmacy (?:in (.+)|within (\d+) km) has (.+) now$/, m => `مفيش صيدلية ${m[1] ? 'في ' + tr(m[1]) : `في حدود ${m[2]} كم`} عندها ${m[3]} دلوقتي`],
  [/^"We don't have (.+), but we have the same medicine under another name": (.+)\. Ask your doctor or pharmacist before you change the medicine\.$/, m => `"مش عندنا ${m[1]}، بس عندنا نفس الدواء باسم تاني": \u2068${m[2]}\u2069. اسأل دكتورك أو الصيدلي قبل ما تغير الدواء.`],
  [/^(.+) in other places$/, m => `${m[1]} في أماكن تانية`],
  [/^· arrives in (\d+) days?$/, m => `· يوصل في ${m[1] === '1' ? 'يوم' : m[1] === '2' ? 'يومين' : m[1] + ' أيام'}`],
  [/^· (\d+) days?$/, m => `· ${m[1] === '1' ? 'يوم' : m[1] === '2' ? 'يومين' : m[1] + ' أيام'}`],
  [/^(\d+) km · shipping$/, m => `${m[1]} كم · شحن`],
  [/^In (.+), outside your search distance$/, m => `في ${tr(m[1])}، بره مسافة البحث`],
  [/^, (?:(.+), )?(\d+(?:\.\d+)?) km$/, m => `، ${m[1] ? tr(m[1]) + '، ' : ''}${m[2]} كم`],
  [/^There is no other medicine with (.+) in our list\.$/, m => `مفيش دواء تاني فيه \u2068${m[1]}\u2069 عندنا.`],
  [/^Search all (Alexandria|Cairo)$/, m => `دور في ${m[1] === 'Cairo' ? 'القاهرة' : 'إسكندرية'} كلها`],
  [/^From (.+), (\d+) km\. Shipping ([\d,.]+) EGP, arrives in (\d+) days?\. Pay cash when it arrives\.$/, m => `من ${tr(m[1])}، ${m[2]} كم. الشحن ${m[3]} جنيه، يوصل في ${m[4] === '1' ? 'يوم' : m[4] === '2' ? 'يومين' : m[4] + ' أيام'}. ادفع كاش لما يوصل.`],
  [/^At the pharmacy in (.+), within 2 hours\.$/, m => `من الصيدلية في ${tr(m[1])}، خلال ساعتين.`],
  [/^Order confirmed\. It arrives in (\d+) days?\. Give the code (\d+) to the courier\.$/, m => `الطلب اتأكد. هيوصل في ${m[1] === '1' ? 'يوم' : m[1] === '2' ? 'يومين' : m[1] + ' أيام'}. ادي الكود ${m[2]} لمندوب الشحن.`],
  [/^Shipped from (.+)\. It arrives in (\d+) days?$/, m => `اتشحن من ${tr(m[1])}. هيوصل في ${m[2] === '1' ? 'يوم' : m[2] === '2' ? 'يومين' : m[2] + ' أيام'}`],
  [/^The pharmacy in (.+) is preparing your order$/, m => `الصيدلية اللي في ${tr(m[1])} بتجهز طلبك`],
  [/^Your order from (.+) was shipped\.$/, m => `طلبك من ${m[1]} اتشحن.`],
  [/^Ship to (.*)$/, m => `شحن لـ${tr(m[1]) || ''}`],
  [/^Your prescription: (\d+) of (\d+) medicines found$/, m => `روشتتك: لقينا ${m[1]} من ${m[2]} أدوية`],
  [/^In (Alexandria|Cairo)$/, m => `في ${tr(m[1])}`],
  [/^Shipped from (.+)$/, m => `هيتشحن من ${tr(m[1])}`],
  [/^Outside (Alexandria|Cairo)$/, m => `بره ${tr(m[1])}`],
  [/^Not in (Alexandria|Cairo) now \((\d+)\)$/, m => `مش موجود في ${tr(m[1])} دلوقتي (${m[2]})`],
  [/^No pharmacy in (Alexandria|Cairo) has it now$/, m => `مفيش صيدلية في ${tr(m[1])} عندها الدواء دلوقتي`],
  [/^The nearest pharmacy outside (Alexandria|Cairo) for each medicine\. Pay cash when it arrives\.$/, m => `أقرب صيدلية بره ${tr(m[1])} لكل دواء. ادفع كاش لما يوصل.`],
  [/^Order (it|all (\d+)) with shipping$/, m => (m[2] ? `اطلب الـ${m[2]} بالشحن` : 'اطلبه بالشحن')],
  [/^(\d+) districts in 2 cities, one search$/, m => `${m[1]} منطقة في مدينتين، بحث واحد`],
  [/^(\d+) (pharmacies have|pharmacy has) it$/, m => (m[1] === '1' ? 'صيدلية واحدة عندها الدواء' : `${m[1]} صيدليات عندها الدواء`)],
  [/^in (all Alexandria|all Cairo|\d+ km), nearest to (.+) first\.$/, m => `في ${m[1] === 'all Alexandria' ? 'إسكندرية كلها' : m[1] === 'all Cairo' ? 'القاهرة كلها' : m[1].replace('km', 'كم')}، الأقرب لـ${m[2] === 'your location' ? 'مكانك' : tr(m[2])} الأول.`],
  [/^No pharmacy within (\d+) km has it now$/, m => `مفيش صيدلية في حدود ${m[1]} كم عندها الدواء دلوقتي`],
  [/^(\d+(?:\.\d+)?) km$/, m => `${m[1]} كم`],
  [/^(\d+(?:[.,]\d+)*) EGP$/, m => `${m[1]} جنيه`],
  [/^(\d+) (packs?|strips?)$/, m => unit(m[1], m[2])],
  [/^for (\d+) (packs?|strips?)(?: \(about (.+) EGP a strip\))?$/, m => `مقابل ${unit(m[1], m[2])}${m[3] ? ` (حوالي ${m[3]} جنيه للشريط)` : ''}`],
  [/^for (.+)$/, m => `للعلبة: ${m[1]}`],
  [/^\(about (.+) EGP a strip\)$/, m => `(حوالي ${m[1]} جنيه للشريط)`],
  [/^Stock updated (.+)$/, m => `المخزن اتحدث ${agoFull(m[1]) || m[1]}`],
  [/^(\d+) (min|h|days) ago$/, m => agoFull(m[0])],
  [/^(\d+) minutes left to pick it up$/, m => `فاضل ${m[1]} دقيقة على الاستلام`],
  [/^(\d+) min$/, m => `${m[1]} دقيقة`],
  [/^Reserve (?!all \d+ here$)(.+)$/, m => `احجز ${m[1]}`],
  [/^Status of (.+)$/, m => `حالة ${m[1]}`], [/^Quantity of (.+)$/, m => `كمية ${m[1]}`],
  [/^Photo (\d+) of (\d+)$/, m => `صورة ${m[1]} من ${m[2]}`],
  [/^(\d+) of (\d+) · Photo: (.+)$/, m => `${m[1]} من ${m[2]} · الصورة: ${m[3] === 'uploaded by the admin' ? 'رفعها الأدمن' : m[3]}`],
  [/^Photo: (.+)$/, m => `الصورة: ${m[1] === 'uploaded by the admin' ? 'رفعها الأدمن' : m[1]}`],
  [/^Remove photo (\d+)$/, m => `شيل الصورة ${m[1]}`],
  [/^(\d+) waiting$/, m => `${m[1]} مستني`],
  [/^Checked on (.+) at$/, m => `اتراجع يوم ${dateAr(m[1])} على`],
  [/^Checked$/, () => 'اتراجع'],
  [/^· price last changed (\d{4})$/, m => `· آخر تغيير في السعر ${m[1]}`],
  [/^Yes, (\d+) strips in a pack$/, m => `أيوه، ${unit(m[1], 'strip')} في العلبة`],
  [/^One pack has (\d+) strips\.$/, m => `العلبة فيها ${unit(m[1], 'strip')}.`],
  [/^Show more \((\d+) left\)$/, m => `اعرض أكتر (فاضل ${m[1]})`],
  [/^(\d+) districts, one search$/, m => `${m[1]} منطقة، بحث واحد`],
  [/^Map of the (\d+) Alexandria districts that Mawjood covers$/, m => `خريطة الـ${m[1]} منطقة اللي موجود بيغطيها في إسكندرية`],
  [/^No medicine in our list matches "(.*)"\.$/, m => `مفيش دواء في القائمة اسمه "${m[1]}".`],
  [/^"(.*)" is not in our medicine list$/, m => `"${m[1]}" مش في قائمة الأدوية`],
  [/^"(.*)" is not in our medicine list yet$/, m => `"${m[1]}" لسه مش في قائمة الأدوية`],
  [/^Looking for it on the web: name, active ingredient, official price and pack photo…$/, () => 'بندور عليه على النت: الاسم، المادة الفعالة، السعر الرسمي وصورة العلبة…'],
  [/^(.+) is not on the market in Egypt now$/, m => `${m[1]} مش موجود في السوق المصري دلوقتي`],
  [/^Pharmacies can not get it at the moment\. Below are medicines with the same active ingredient and strength\.$/, () => 'الصيدليات مش لاقياه دلوقتي. تحت أدوية ليها نفس المادة الفعالة ونفس التركيز.'],
  [/^Same medicine under another name \((.+)\)\. Ask your doctor or pharmacist before you change the medicine\.$/, m => `نفس الدواء باسم تاني (\u2068${m[1]}\u2069). اسأل دكتورك أو الصيدلي قبل ما تغير الدواء.`],
  [/^(\d+) pharmacy has it near you$/, () => 'صيدلية واحدة قريبة منك عندها'],
  [/^(\d+) pharmacies have it near you$/, m => `${m[1] === '2' ? 'صيدليتين' : m[1] + ' صيدليات'} قريبة منك عندها`],
  [/^Nearest: (.+), ([\d.]+) km$/, m => `الأقرب: ${m[1]}، ${m[2]} كم`],
  [/^No pharmacy has it now$/, () => 'مفيش صيدلية عندها دلوقتي'],
  [/^There is no other medicine with the same active ingredient and strength in our list\.$/, () => 'مفيش دواء تاني بنفس المادة الفعالة والتركيز في قائمتنا.'],
  [/^Added to Mawjood from the web when a patient searched for it\.( Our team has not checked it yet\.)?$/, m => `اتضاف لموجود من النت لما مريض دور عليه.${m[1] ? ' فريقنا لسه ماراجعوش.' : ''}`],
  [/^We could not find a medicine sold in Egypt called "(.*)"\. Check the spelling\.$/, m => `مالقيناش دواء بيتباع في مصر اسمه "${m[1]}". راجع الكتابة.`],
  [/^The web search did not answer\. Try again in a minute\.$/, () => 'البحث على النت مارجعش رد. جرب كمان دقيقة.'],
  [/^The web search is busy right now\. Try again in a minute\.$/, () => 'البحث على النت مشغول دلوقتي. جرب كمان دقيقة.'],
  [/^You can look up 15 new medicines a day\.$/, () => 'تقدر تدور على 15 دواء جديد في اليوم.'],
  [/^We looked for this name today and could not find a medicine sold in Egypt with it\.$/, () => 'دورنا على الاسم ده النهارده ومالقيناش دواء بيتباع في مصر بيه.'],
  [/^Write the medicine name \(3 to 60 letters\)\.$/, () => 'اكتب اسم الدواء (من 3 لـ 60 حرف).'],
  [/^Added from the web, not checked \((\d+)\)$/, m => `اتضافت من النت ولسه ماتراجعتش (${m[1]})`],
  [/^Check the spelling, or try the active ingredient instead of the trade name\.$/, () => 'راجع الكتابة، أو جرب المادة الفعالة بدل الاسم التجاري.'],
  [/^The pharmacy rejected it: (.*)$/, m => `الصيدلية رفضت: ${m[1]}`],
  [/^Sent (.+)$/, m => `اتبعت ${dateAr(m[1])}`],
  [/^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(, \d\d:\d\d)?$/, m => dateAr(m[0])],
  [/^Welcome, (.+)\.$/, m => `أهلاً يا ${m[1]}.`],
  [/^(.+) accepted your reservation\.$/, m => `${m[1]} قبلت حجزك.`],
  [/^(.+) rejected your reservation\.$/, m => `${m[1]} رفضت حجزك.`],
  [/^(.+) accepted your reservation of (.+)\. Pickup code: (\d+)\. Please pick it up within 2 hours\.$/, m => `${m[1]} قبلت حجزك لـ ${m[2]}. كود الاستلام: ${m[3]}. استلمه خلال ساعتين.`],
  [/^(.+) accepted your reservation\. Your pickup code is (\d+)\.$/, m => `${m[1]} قبلت حجزك. كود الاستلام ${m[2]}.`],
  [/^(.+) rejected your reservation of (.+)\. Reason: (.*)$/, m => `${m[1]} رفضت حجزك لـ ${m[2]}. السبب: ${m[3]}`],
  [/^(.+) is available$/, m => `${m[1]} متوفر`],
  [/^(.+) is now available at (.+)$/, m => `${m[1]} بقى متوفر في ${m[2]}`],
  [/^(\d+) (packs?|strips?|pack\(s\)) of (.+) are waiting for your decision\.$/, m => `${unit(m[1], m[2])} من ${m[3]} مستنيين قرارك.`],
  [/^Mawjood: your verification code is (\d+)\. It expires in 5 minutes\.$/, m => `موجود: كود التأكيد ${m[1]}. صالح لمدة 5 دقايق.`],
  [/^Mawjood: your password reset code is (\d+)\. It expires in 5 minutes\.$/, m => `موجود: كود تغيير كلمة السر ${m[1]}. صالح لمدة 5 دقايق.`],
  [/^Mawjood: your pharmacy registration was rejected\. Reason: (.*)$/, m => `موجود: تسجيل صيدليتك اترفض. السبب: ${m[1]}`],
  [/^Location is blocked\. Using (.+)\.$/, m => `المكان مقفول. هنستخدم ${tr(m[1])}.`],
  [/^Please wait (\d+) seconds before asking for a new code\.$/, m => `استنى ${m[1]} ثانية قبل ما تطلب كود جديد.`],
  [/^This account is locked for (\d+) more minutes after 5 wrong attempts\.$/, m => `الحساب مقفول ${m[1]} دقيقة كمان بعد 5 محاولات غلط.`],
  [/^The file is missing the column "(.*)"\.$/, m => `الملف ناقصه العمود "${m[1]}".`],
  [/^This page is only for the (.+) role\.$/, m => `الصفحة دي لـ${tr(m[1])} بس.`],
  [/^(.+), (.+)\. Accept or reject new reservations, then confirm the pickup when the patient comes\. An accepted reservation waits 2 hours\.$/,
    m => `${m[1]}، ${tr(m[2])}. ${D['Accept or reject new reservations, then confirm the pickup when the patient comes. An accepted reservation waits 2 hours.']}`],
  [/^(\d+) medicines? (?:was|were) not updated in 48 hours\. Patients see a warning on (?:it|them)\.$/, m => `${m[1]} دواء متحدثوش من 48 ساعة، والمرضى بيشوفوا تحذير عليهم.`],
  [/^(\d+) medicines? (?:was|were) not updated in the last 48 hours\. Patients see a warning on these\. They are marked in the table\.$/,
    m => `${m[1]} دواء متحدثوش في آخر 48 ساعة. المرضى بيشوفوا تحذير عليهم، وهما متعلمين في الجدول.`],
  [/^Not matched: (.*)\. Check that the trade name and strength are written as in the template\.$/, m => `ماتطابقوش: ${m[1]}. اتأكد إن الاسم والتركيز مكتوبين زي النموذج.`],
  [/^Shortage report, (.+)$/, m => `تقرير النقص، ${m[1]}`],
  [/^Medicines that patients searched for and did not find, per Alexandria district, from the saved searches\. Made by Mawjood on (.+)\.$/,
    m => `الأدوية اللي الناس دورت عليها ومالقيتهاش، لكل منطقة في إسكندرية، من البحث المتسجل. عمله موجود يوم ${m[1]}.`],
  [/^Pharmacist: (.+)$/, m => `الصيدلي: ${m[1]}`], [/^Phone (.+)$/, m => `تليفون ${m[1]}`],
  [/^Searching from (.+)$/, m => `بندور من ${tr(m[1])}`],
  [/^has (?:all (\d+) medicines|the medicine) you can get in (Alexandria|Cairo), ([\d.]+) km from (.+)\.$/, m => `عندها ${m[1] ? `الـ ${m[1]} أدوية اللي ممكن تلاقيها` : 'الدواء اللي ممكن تلاقيه'} في ${tr(m[2])}، على بعد ${m[3]} كم من ${m[4] === 'you' ? 'مكانك' : tr(m[4])}.`],
  [/^has all (\d+) medicines? you can get now, ([\d.]+) km from (.+)\.$/, m => `عندها الـ ${m[1]} أدوية اللي ممكن تتلاقي دلوقتي، على بعد ${m[2]} كم من ${m[3] === 'you' ? 'مكانك' : tr(m[3])}.`],
  [/^Or closer, from (\d+) pharmacies$/, m => `أو أقرب، من ${m[1]} صيدليات`],
  [/^Each medicine from the pharmacy nearest to you, all within ([\d.]+) km\.$/, m => `كل دواء من أقرب صيدلية ليك، وكلهم في حدود ${m[1]} كم.`],
  [/^(\d+) pharmacies$/, m => `${m[1]} صيدليات`],
  [/^Not found \((\d+)\)$/, m => `مش موجود (${m[1]})`],
  [/^Reserve all (\d+) here$/, m => `احجز الـ ${m[1]} هنا`],
  [/^(\d+) reservations? sent\. Now reserve the rest\.$/, m => `اتبعت ${m[1]} حجز. احجز الباقي دلوقتي.`],
  [/^(\d+) reservations? sent\. Waiting for the pharmacist\.$/, m => `اتبعت ${m[1]} حجوزات. مستنيين الصيدلي.`],
  [/^, ([\d.]+) km$/, m => `، ${m[1]} كم`],
  [/^\(within (\d+) m\)$/, m => `(في حدود ${m[1]} متر)`],
  [/^([^:·]{2,40}): (.+)$/, m => { const r = translate(m[2]); return r == null ? null : `${m[1]}: ${r}`; }],
  [/^Directions to (.+)$/, m => `الطريق لـ ${m[1]}`],
  [/^([\d.]+) km · about (\d+) min by car$/, m => { const n = Number(m[2]); return `${m[1]} كم · حوالي ${n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : n <= 10 ? n + ' دقايق' : n + ' دقيقة'} بالعربية`; }],
  [/^Delivery fee (.+) for ([\d.]+) km\. Pay cash at the door\.$/, m => `مصاريف التوصيل ${m[1].replace(' EGP', ' جنيه')} لمسافة ${m[2]} كم. الدفع كاش عند الباب.`],
  [/^Delivery fee (.+)\. Pay cash at the door\.$/, m => `مصاريف التوصيل ${m[1].replace(' EGP', ' جنيه')}. الدفع كاش عند الباب.`],
  [/^Delivery fee$/, () => 'مصاريف التوصيل'],
  [/^This pharmacy delivers within ([\d.]+) km only\.$/, m => `الصيدلية دي بتوصّل في حدود ${m[1]} كم بس.`],
  [/^This pharmacy delivers within ([\d.]+) km only\. Choose pickup or a nearer pharmacy\.$/, m => `الصيدلية دي بتوصّل في حدود ${m[1]} كم بس. اختار استلام أو صيدلية أقرب.`],
  [/^This pharmacy delivers within ([\d.]+) km only\. You can pick it up\.$/, m => `الصيدلية دي بتوصّل في حدود ${m[1]} كم بس. تقدر تستلمه من الصيدلية.`],
  [/^You can order up to (\d+) (packs?|strips?)(?: of this medicine)? here\.$/, m => `تقدر تطلب لحد ${unit(m[1], m[2])} هنا.`],
  [/^(\d+) (packs?|strips?) ×$/, m => `${unit(m[1], m[2])} ×`],
  [/^Order confirmed\. Your pickup code is (\d+)\.$/, m => `الطلب اتأكد. كود الاستلام ${m[1]}.`],
  [/^Order confirmed\. Give the code (\d+) to the delivery person\.$/, m => `الطلب اتأكد. ادّي الكود ${m[1]} للمندوب.`],
  [/^(\d+) orders? confirmed\. Your codes are in My reservations\.$/, m => `اتأكد ${m[1]} طلب. الأكواد في حجوزاتي.`],
  [/^(\d+) orders? confirmed\. Now reserve the rest\.$/, m => `اتأكد ${m[1]} طلب. احجز الباقي دلوقتي.`],
  [/^Your order from (.+) is on the way\.$/, m => `طلبك من ${m[1]} في الطريق.`],
  [/^(.+) cancelled your order\.$/, m => `${m[1]} لغت طلبك.`],
  [/^The pharmacy cancelled it: (.*)$/, m => `الصيدلية لغته: ${m[1]}`],
  [/^Give this code to the delivery person when you get the medicine\.(?: Pay)?$/, () => 'ادّي الكود ده للمندوب لما تستلم الدواء. ادفع'],
  [/^cash, delivery included\.$/, () => 'كاش، شامل التوصيل.'],
  [/^Go to the pharmacy and show this code\. Pay$/, () => 'روح الصيدلية ووريهم الكود ده. ادفع'],
  [/^at the pharmacy\.$/, () => 'في الصيدلية.'],
  [/^How many (packs|strips)$/, m => (m[1] === 'strips' ? 'كام شريط' : 'كام علبة')],
  [/^(.+) is preparing your order of (.+) for delivery\. Give the code (\d+) to the delivery person\.$/, m => `${m[1]} بتجهز طلبك من ${m[2]} للتوصيل. ادّي الكود ${m[3]} للمندوب.`],
  [/^(.+) is keeping (.+) for you\. Pickup code: (\d+)\. Please pick it up within 2 hours\.$/, m => `${m[1]} حاجزة ${m[2]} ليك. كود الاستلام: ${m[3]}. استلمه خلال ساعتين.`],
  [/^Your order of (.+) left (.+) and is on the way to you\.$/, m => `طلبك من ${m[1]} خرج من ${m[2]} وفي الطريق ليك.`],
  [/^(.+) cancelled your order of (.+)\. Reason: (.*)$/, m => `${m[1]} لغت طلبك من ${m[2]}. السبب: ${m[3]}`],
  [/^(\d+) (packs?|strips?) of (.+), (pickup|delivery to (.+))\.$/, m => `${unit(m[1], m[2])} من ${m[3]}، ${m[4] === 'pickup' ? 'استلام من الصيدلية' : 'توصيل لـ ' + m[5]}.`],
  [/^Location saved: (.+)$/, m => `المكان اتحفظ: ${m[1]}`],
  [/^The code of your order of (.+) changed\. The new code is (\d+)\.$/, m => `كود طلبك من ${m[1]} اتغيّر. الكود الجديد ${m[2]}.`],
  [/^Packs of (.+)$/, m => `علب ${m[1]}`], [/^Single strips of (.+)$/, m => `شرايط ${m[1]}`],
  [/^Send it within (\d+) hours, or the order ends\.$/, m => `ابعته خلال ${hoursAr(m[1])}، وإلا الطلب هينتهي.`],
  [/^(\d+) days on the way$/, m => `في الطريق من ${m[1] <= 10 ? m[1] + ' أيام' : m[1] + ' يوم'}`],
  [/^Your order of (.+) ended, because (.+) did not send it in (\d+) hours\. You paid nothing\. Please order from another pharmacy\.$/, m => `طلبك من ${m[1]} انتهى، لأن ${m[2]} مابعتتوش خلال ${m[3]} ساعة. مادفعتش حاجة. اطلبه من صيدلية تانية.`],
  [/^The order of (.+) ended, because it was not sent in (\d+) hours\. The amount is back in your stock\.$/, m => `طلب ${m[1]} انتهى لأنه ماتبعتش خلال ${m[2]} ساعة. الكمية رجعت لمخزنك.`],
  [/^(24 hours|\d{1,2}(?::\d\d)? [AP]M - \d{1,2}(?::\d\d)? [AP]M)(?:, closed ([A-Z][a-z]+day(?:, [A-Z][a-z]+day)*))?$/, m => (m[1] === '24 hours' ? '24 ساعة' : `من ${clockAr(m[1]).replace(' - ', ' لـ ')}`)
    + (m[2] ? `، إجازة ${clockAr(m[2]).replaceAll(', ', ' و')}` : '')],
  [/^Open until (.+)$/, m => `مفتوحة لحد ${clockAr(m[1])}`], [/^Closed now, opens (.+?)(\.?)$/, m => `مقفولة دلوقتي، بتفتح ${clockAr(m[1])}${m[2]}`],
  [/^The pharmacy closes (.+)\.$/, m => `الصيدلية بتقفل ${clockAr(m[1])}.`],
  [/^Pick it up before (.+)$/, m => `استلمه قبل ${clockAr(m[1])}`], [/^Pickup until (.+)$/, m => `الاستلام لحد ${clockAr(m[1])}`],
  [/^(.+) (is keeping|accepted your reservation of) (.+?)(?: for you)?\. Pickup code: (\d+)\. Please pick it up before (.+)\.$/, m => `${m[1]} ${m[2] === 'is keeping' ? `حاجزة ${m[3]} ليك` : `قبلت حجزك لـ ${m[3]}`}. كود الاستلام: ${m[4]}. استلمه قبل ${clockAr(m[5])}.`],
  // new patterns go above this line
];

// Arabic text runs right to left, so a Latin or number run inside it ("30 f.c. tablets", "9 AM - 2 AM") is isolated to keep its own order.
const LATIN = /[A-Za-z0-9][A-Za-z0-9 .,:+\/%&'()-]*[A-Za-z0-9.)%]|[A-Za-z]/g;
const iso = s => s.replace(LATIN, r => (/[A-Za-z]/.test(r) && /\d|\s/.test(r) ? '\u2068' + r + '\u2069' : r));

const hoursAr = n => (+n === 2 ? 'ساعتين' : +n <= 10 ? `${n} ساعات` : `${n} ساعة`);

export function translate(raw) {
  const t = raw.replace(/\s+/g, ' ').trim();
  if (!t || !/[A-Za-z]/.test(t)) return null;
  if (t in D) return D[t];
  for (const [re, f] of P) { const m = t.match(re); if (m) { const r = f(m); if (r) return r; } }
  if (t.includes(' · ')) {                                   // "Bisoprolol · Tablets · 40 EGP": translate each part that we know
    const parts = t.split(' · '); let changed = false;
    const out = parts.map(p => { const r = translate(p); if (r != null) { changed = true; return r; } return p; });
    if (changed) return out.join(' · ');
  }
  return null;
}

const done = new WeakMap();                                   // node -> the Arabic we wrote, so we do not translate twice
function doText(n) {
  if (done.get(n) === n.nodeValue) return;
  const p = n.parentElement;
  if (!p || p.closest('script,style,[data-noi18n],.ar,input,textarea,code')) return;
  let r = translate(n.nodeValue);
  if (r != null) r = iso(r);
  else if (/^\s*\d.*[A-Za-z]/.test(n.nodeValue) && !n.nodeValue.includes('\u2068')) r = '\u2068' + n.nodeValue.trim() + '\u2069';
  if (r != null) {
    const lead = n.nodeValue.match(/^\s*/)[0], tail = n.nodeValue.match(/\s*$/)[0];
    n.nodeValue = lead + r + tail;
  }
  done.set(n, n.nodeValue);
}
function doEl(el) {
  for (const a of ['placeholder', 'aria-label', 'title', 'label']) {
    const v = el.getAttribute && el.getAttribute(a);
    if (v && !el.dataset['i18n' + a.replace('-', '')]) {
      const r = translate(v);
      if (r != null) el.setAttribute(a, r);
      el.dataset['i18n' + a.replace('-', '')] = '1';
    }
  }
}
function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1) return;
  doEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n; while ((n = w.nextNode())) n.nodeType === 3 ? doText(n) : doEl(n);
}

export function startI18n() {
  const lang = getLang();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  if (lang !== 'ar') return;
  document.title = 'موجود | لاقي دواك في إسكندرية والقاهرة';
  const nativeConfirm = window.confirm.bind(window);
  window.confirm = m => nativeConfirm(translate(m) ?? m);
  walk(document.body);
  new MutationObserver(list => {
    for (const r of list) {
      if (r.type === 'characterData') doText(r.target);
      else if (r.type === 'attributes') { if (r.target.dataset) delete r.target.dataset['i18n' + r.attributeName.replace('-', '')]; doEl(r.target); }
      else r.addedNodes.forEach(walk);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title', 'label'] });
}
