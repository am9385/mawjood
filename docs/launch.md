# خطوات النشر (Phase 5)

الورقة دي بتنقل شغل `dev` للموقع الـ live. **ماتبدأش قبل ما الدرجة تطلع، وكل خطوة بموافقتك.**
كل خطوة فيها: تعمل إيه، تتأكد إزاي، وترجع إزاي.

**اتجرّب محليًا (25 ديسمبر 2026):** الـ backup، وكل الـ migrations في عملية واحدة، وعملية وقعت في النص (مفيش حاجة اتغيرت)، والرجوع من الـ backup (نفس السطور والدوال بالظبط).
**ماتجربش:** أي خطوة على Supabase نفسه. عشان كده فيه مشروع تجربة قبل الـ live.

## الترتيب باختصار

| # | الخطوة | الموقع واقف؟ | الرجوع |
|---|---|---|---|
| 1 | تجهيز المفاتيح | لأ | مفيش حاجة اتغيرت |
| 2 | backup | لأ | مفيش حاجة اتغيرت |
| 3 | بروفة على مشروع Supabase للتجربة | لأ | امسح مشروع التجربة |
| 4 | رفع الـ functions على الـ live | لأ | مش مستخدمة لسه، سيبها |
| 5 | الـ migrations على الـ live | **دقايق** | لو وقعت بترجع لوحدها |
| 6 | الواجهة (`main`) | بيرجع يشتغل | `git revert` |
| 7 | تجربة كاملة على الـ live | لأ | حسب المشكلة |
| 8 | قفل الديمو | لأ | نفس الزرار |

**ليه 5 و 6 ورا بعض على طول:** الواجهة القديمة مع الـ database الجديدة مابتعرفش تعمل حساب جديد، ولا تغيّر كلمة سر، ولا تطلب دواء بروشتة. الباقي شغال. فاختار وقت هادي، زي الساعة 4 الفجر.

## الخطوة 0: قبل أي حاجة
- الدرجة طلعت، والـ tests كلها ناجحة: `cd dev` وبعدها `npm test`.
- مفيش تعديلات مش محفوظة: `git status` فاضي وانت على `dev`.
- الأوامر هنا PowerShell، ومن فولدر المشروع. **كلمة سر الـ database تكتبها إنت لما الأمر يسألك. ماتحطهاش في ملف ولا في الشات.**

الرابط من Supabase: Connect ثم Session pooler. انسخه **من غير كلمة السر**، وحطه مكان `...`:

```powershell
$live = "postgresql://postgres.PROJECT@HOST:5432/postgres"
```
```powershell
$bin = "$env:USERPROFILE\pg17\pgsql\bin"
```
```powershell
$out = "$env:USERPROFILE\mawjood-backup"; New-Item -ItemType Directory -Force $out
```
**ماتنساش ده**، من غيره العربي ممكن يتكتب غلط في الـ database:

```powershell
$env:PGCLIENTENCODING = "UTF8"
```

- المتغيرات دي بتروح لما تقفل الـ terminal. لو فتحت واحد جديد، اكتبهم تاني.
- سطور `NOTICE` عادية. اللي يوقفك هو `ERROR` بس.

## الخطوة 1: المفاتيح (مجانية)
1. **Brevo:** اعمل حساب، أكّد إيميل المرسل، وخد API key. دول `MAIL_KEY` و `MAIL_FROM`.
2. **الإشعارات:** `node dev/push-keys.mjs` بيطلع `VAPID_PUBLIC` و `VAPID_PRIVATE`. اعملهم **مرة واحدة**: لو اتغيروا، كل اللي فعّل الإشعارات لازم يفعّلها تاني.
3. احفظهم في password manager.

**اتأكد:** عندك 4 قيم. **الرجوع:** مفيش حاجة اتغيرت.

## الخطوة 2: backup
الخطة المجانية مافيهاش backup تلقائي، فده الوحيد اللي عندك.

```powershell
& "$bin\pg_dump.exe" $live --schema=public --no-owner -f "$out\before.sql"
```

**اتأكد:** الملف موجود وآخره سطر `PostgreSQL database dump complete`:

```powershell
Get-Content "$out\before.sql" -Tail 5
```

واكتب الأعداد دي على جنب. شغّلها في SQL Editor:

```sql
select 'users' t, count(*) from users union all select 'pharmacies', count(*) from pharmacies union all select 'stock', count(*) from stock
union all select 'reservations', count(*) from reservations union all select 'open orders', count(*) from reservations where status in ('waiting','accepted','on_the_way')
union all select 'alerts', count(*) from alerts union all select 'searches', count(*) from searches union all select 'photos', count(*) from prescription_photos;
```

- لو `pg_dump` قال إن نسخة السيرفر أحدث منه، محتاج pg_dump بنفس الرقم. **ماتكملش من غير backup.**
- الملف فيه أرقام ناس وصور روشتات: **ماتحطوش في الـ repo ولا تبعته لحد**، وامسحه بعد شهر.

## الخطوة 3: بروفة على مشروع تجربة
1. اعمل مشروع Supabase مجاني جديد، نفس الـ region. (المجاني بيسمح بمشروعين شغالين.)
2. Database ثم Extensions: فعّل `pg_cron`.
3. خد الرابط بتاعه زي الخطوة 0، ورقم المشروع (Project ref):

```powershell
$test = "postgresql://postgres.TESTPROJECT@HOST:5432/postgres"; $ref = "TESTPROJECT"
```

4. حط فيه نسخة الـ live. **الأمر ده بيمسح اللي في المشروع، فراجع إن الرابط `$test`:**

```powershell
"drop schema public cascade;" | Out-File "$out\empty.sql" -Encoding ascii
```
```powershell
& "$bin\psql.exe" $test --single-transaction -v ON_ERROR_STOP=1 -q -f "$out\empty.sql" -f "$out\before.sql"
```

5. **مهم:** migration 042 و 045 فيهم عنوان المشروع الـ live. اعمل نسخة بعنوان مشروع التجربة:

```powershell
New-Item -ItemType Directory -Force "$out\test"; Get-ChildItem supabase\migrations\*.sql | Where-Object { [int]$_.Name.Substring(0,3) -ge 34 } | ForEach-Object { [IO.File]::WriteAllText("$out\test\$($_.Name)", [IO.File]::ReadAllText($_.FullName).Replace("kbwukivhvnqwiosixrzg", $ref)) }
```
```powershell
$files = Get-ChildItem "$out\test\*.sql" | Sort-Object Name | ForEach-Object { "-f"; $_.FullName }; & "$bin\psql.exe" $test --single-transaction -v ON_ERROR_STOP=1 -q @files
```

6. ارفع الـ functions التلاتة (زي الخطوة 4) على مشروع التجربة، وحط الـ secrets. **دي أول مرة يشتغلوا في Deno** (4B.3).
7. غيّر العنوان والـ key في `web/js/config.js` **على جهازك بس، من غير commit**، وافتح الموقع بـ `dev\start.cmd`. جرّب قايمة الخطوة 7.
8. رجّع الملف: `git checkout web/js/config.js`.

**اتأكد:**
- أعداد الخطوة 2 زي ما هي (جدول `prescription_photos` بقى اسمه `photos`، وعدده بيزيد لأن التراخيص اتنقلت ليه).
- إيميل حقيقي وصلك بكود، وإشعار وصل لموبايل أندرويد حقيقي.
- صورة روشتة اترفعت وظهرت للصيدلي، وفي Storage الـ bucket `private` مش public.
- Integrations ثم Cron: فيه `mawjood-expire-old` لو نقلته، و `mawjood-photos-tidy`. بعد ساعة، شوف إنها نجحت.

**لو فيه مشكلة:** الـ live ماتلمسش. قولي الخطأ وأصلحه بـ migration جديدة. **ماتكملش للخطوة 4 إلا والقايمة كلها ناجحة.**
**بعد ما تخلص:** امسح مشروع التجربة، لأن فيه بيانات الناس.

## الخطوة 4: الـ functions على الـ live
الواجهة القديمة مابتستخدمهمش، فرفعهم بدري آمن. `read-prescription` و `learn-medicine` ماتغيروش، سيبهم.

1. Edge Functions ثم Secrets: حط `MAIL_KEY` و `MAIL_FROM` و `VAPID_PUBLIC` و `VAPID_PRIVATE`.
2. ارفعهم. الأمر بينزّل أداة Supabase وبيطلب منك تدخل بحسابك:

```powershell
npx supabase functions deploy account photos push --no-verify-jwt --project-ref kbwukivhvnqwiosixrzg
```

**اتأكد:** لازم يرد `ready : True`، والتاني يرد بالمفتاح العام:

```powershell
Invoke-RestMethod -Method Post -ContentType "application/json" -Body '{"action":"status"}' https://kbwukivhvnqwiosixrzg.supabase.co/functions/v1/account
```
```powershell
Invoke-RestMethod -Method Post -ContentType "application/json" -Body '{"action":"key"}' https://kbwukivhvnqwiosixrzg.supabase.co/functions/v1/push
```

- `ready : False` معناه إن الـ secrets ناقصة. `401` معناه إن `--no-verify-jwt` ماتطبقتش.

**الرجوع:** سيبهم، محدش بيناديهم لسه.

## الخطوة 5: الـ migrations على الـ live
1. **backup جديد** (كرر الخطوة 2 باسم `before2.sql`)، لأن فيه طلبات جديدة من ساعة الأولاني.
2. شغّل الكل في عملية واحدة. لو أي ملف وقع، **مفيش حاجة بتتغير**:

```powershell
$files = Get-ChildItem supabase\migrations\*.sql | Sort-Object Name | Where-Object { [int]$_.Name.Substring(0,3) -ge 34 } | ForEach-Object { "-f"; $_.FullName }; & "$bin\psql.exe" $live --single-transaction -v ON_ERROR_STOP=1 -q @files
```

**اتأكد:** مفيش كلمة `ERROR`، والعربي سليم: افتح جدول `medicines` وبص على `name_ar`. وبعدها في SQL Editor:

```sql
select to_regclass('public.photos') photos, (select count(*) from reservations where status in ('accepted','on_the_way') and not held) old_orders_without_stock,
       (select count(*) from cron.job) timers, exists (select 1 from storage.buckets where id = 'private' and not public) private_photos;
```

- `photos` مش فاضي، و `private_photos` = true، و `timers` = 4 على الأقل. `old_orders_without_stock` = طلبات قديمة مخزنها كان أقل من الطلب: كلّم صيدلياتها.

**الرجوع:** شوف «الرجوع الكامل» تحت. **أول طلب جديد بعد التحديث هو نقطة اللا عودة:** الرجوع بعده بيضيّعه.

## الخطوة 6: الواجهة، على طول بعد 5
```powershell
git checkout main; if ($?) { git merge --no-ff dev -m "Launch: phases 0 to 4B" }; if ($?) { git push origin main }
```

**اتأكد:** في GitHub ثم Actions الـ Pages خلصت (دقيقة أو اتنين). افتح الموقع في نافذة خاصة، ولازم تلاقي في الـ source نفس رقم `?v=` اللي في `web/index.html`.
اللي كان فاتح الموقع لازم يعمل refresh.

**الرجوع (الواجهة بس):** مفيد بس لو الـ database كمان رجعت، لأن الواجهة القديمة مش كاملة مع الـ database الجديدة:

```powershell
git revert -m 1 HEAD --no-edit; if ($?) { git push origin main }
```

## الخطوة 7: تجربة على الـ live (من موبايل حقيقي)
- [ ] مريض جديد: حساب بإيميل، الكود وصل، دخل.
- [ ] «نسيت كلمة السر»: الكود وصل وكلمة السر اتغيرت.
- [ ] بحث، طلب استلام، والمخزن نقص عند الصيدلي. إلغاء، والكمية رجعت.
- [ ] طلب دواء بروشتة: الصورة ظهرت للصيدلي بس.
- [ ] طلب قديم من قبل التحديث: ظاهر، وبيتقفل بالكود.
- [ ] الصيدلي: رفع ملف مخزن، وتأكيد استلام بالكود.
- [ ] الأدمن: صفحة «النظام» من غير أعطال جديدة، والصيدليات المستنية ظاهرة.
- [ ] إشعار وصل والموقع مقفول (أندرويد، وآيفون بعد «إضافة للشاشة الرئيسية»).

**لو حاجة وقعت:**

| المشكلة | تعمل إيه |
|---|---|
| الكود مابيوصلش | Brevo ثم Logs، والـ spam، و `MAIL_FROM` متأكد. الحسابات القديمة بتدخل عادي |
| الصور مابتترفعش | Edge Functions ثم photos ثم Logs. الطلب من غير روشتة شغال |
| الإشعارات مابتوصلش | مش خطر: الرسايل بتظهر جوه الموقع |
| صفحة واحدة بايظة | صلّحها بـ commit جديد. ماترجعش |
| **الطلبات أو الدخول مش شغالين خالص** | «الرجوع الكامل» |

## الخطوة 8: قبل أول مريض حقيقي
1. أدمن ثم «النظام»: **اقفل الديمو**. اتأكد إن الصيدليات التجريبية اختفت من البحث.
2. غيّر كلمة سر الأدمن.
3. كلّم كل صيدلية على تليفونها قبل «موافقة».
4. لو إذن الصور ماجاش: اقفل صور المواقع التانية من نفس الصفحة (4B.6).
5. اسأل متخصص عن قواعد بيع وتوصيل الأدوية أونلاين.

**بعد 24 ساعة:** بص على صفحة «النظام»، وعلى Cron، وعلى مساحة الـ database في Supabase.

## الرجوع الكامل
آخر حل، لأن **كل طلب وحساب جه بعد الـ backup بيضيع**. لو المشكلة في حاجة واحدة، migration جديدة أأمن.

1. backup للحالة الحالية الأول (الخطوة 2 باسم `broken.sql`)، عشان اللي جه بعد التحديث مايضيعش للأبد.
2. رجّع الـ database. **راجع الرابط واسم الملف مرتين:**

```powershell
& "$bin\psql.exe" $live --single-transaction -v ON_ERROR_STOP=1 -q -f "$out\empty.sql" -f "$out\before2.sql"
```

3. وقّف الـ timer الجديد من SQL Editor: `select cron.unschedule('mawjood-photos-tidy');`
4. رجّع الواجهة (الأمر في الخطوة 6).

**اتأكد:** أعداد الخطوة 2 رجعت، والدخول وطلب استلام شغالين.
**خد بالك:** لو تنضيف الصور اشتغل بعد التحديث، الصور القديمة فضلت في الـ backup، فمش بتضيع.
