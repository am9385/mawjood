# Mawjood (موجود)

Mawjood helps patients in **Alexandria and Cairo** find a scarce medicine in the nearest pharmacy **before** they go out.
The search covers every district of both cities (21 districts of Alexandria, 15 of Cairo, a demo pharmacy in each).
The patient searches by trade name or active ingredient, sees which nearby pharmacies have it (list or map), and orders
packs or single strips with a 4-digit code: pickup, delivery, or shipping from another city.
When the medicine is missing, Mawjood answers like a pharmacist: first a medicine with the same active ingredient and
strength near the patient, then the same medicine in the nearest other cities (Giza, Beheira, Kafr El Sheikh, Gharbia,
Menoufia, Dakahlia, Matrouh), with the shipping fee and days. A prescription photo becomes a plan that covers every medicine.
Pharmacists keep their stock up to date and handle the orders. The admin verifies pharmacies, manages the medicine catalog
(which also learns new medicines from the web) and reads the shortage report.

CSE251 Software Engineering project, Alamein International University.
Team members: **Anas Mohamed (22101300)**. I worked on this project alone.

| | Link |
|---|---|
| Website | https://am9385.github.io/mawjood/web/ |
| Admin log in | https://am9385.github.io/mawjood/web/admin/ |
| Clickable prototype | https://am9385.github.io/mawjood/prototype/ |
| Demo video | https://am9385.github.io/mawjood/video/ |

## Demo accounts

The demo patient and pharmacist use the password `Mawjood2026`.

| User type | Phone | What to try |
|---|---|---|
| Patient | 01000000001 | Search "Concor" in All Alexandria (found in many districts), "Augmentin" with 5 km (not found, alternatives, notify me) then All Alexandria (found in Abu Qir), "Mixtard 30" (only in other cities, with shipping), order, my reservations |
| Pharmacist | 01000000002 | Orders: send a delivery out, cancel with a reason, close an order with its code; update stock, upload a stock file, local demand |

The admin has his own log in link: https://am9385.github.io/mawjood/web/admin/ (it opens `#/admin`).
Only the project owner has the admin account, and he can change its password from the admin page "Password".
Patients and pharmacists log in from the normal page, and an admin account is refused there.

You can also create a new patient account or register a new pharmacy from the home page.
The codes for a new account and for a forgotten password go to the user's email. The shared demo accounts can not be reset or deleted.
The admin can turn the whole demo off (sample pharmacies, shared accounts, automatic answers) on the page "System".

## What each user type can do

| User type | Pages | Requirements (PM1 numbering) |
|---|---|---|
| Visitor | Home, Log in, Create account + email code, Forgot password, Register a pharmacy | 1, 2, 4 |
| Patient | Search (list and map, outdated label, alternatives, notify me, report wrong stock, exact current location), Order a prescription (photo read by AI, nearest pharmacy with everything, alternatives), order packs or single strips (pickup, delivery or shipping), My reservations, Notifications (also on the phone), My account (privacy, delete the account). Every page in English or Arabic | 6, 7, 8, 9, 10, 15, 17, 19.1 |
| Pharmacist | Registration status, Orders (send out, cancel with reason, confirm the code), Stock, Upload file (the Excel / CSV report of the pharmacy's own program, checked by the pharmacist before it is saved), Local demand, Notifications | 11, 12, 13, 14, 15, 16 |
| Admin | Pharmacies (license check), Catalog, Wrong-stock reports, Shortage report (PDF), System (usage, errors, demo switch), Password. Own log in link | 5, 18, 19, 20 |

Each page checks the role: a patient can not open the pharmacist or admin pages, and the backend refuses
any call from the wrong role (requirement 2.2).

## How it is built

```
Browser (GitHub Pages)                    Supabase (free plan)
web/  HTML + CSS + JavaScript   --rpc-->  Postgres functions (backend)  -->  Postgres tables (database)
      one page per user type              supabase/migrations/002_backend.sql    supabase/migrations/001_schema.sql
```

* **Frontend** (`web/`): plain HTML, CSS and JavaScript modules, no build step. `js/app.js` is the router,
  `js/pages/*.js` has the pages of each user type, `js/api.js` calls the backend. The map uses Leaflet and
  OpenStreetMap, the stock file is read with SheetJS.
* **Backend** (`supabase/migrations/002_backend.sql`): the business logic is written as Postgres functions
  (PL/pgSQL) and called with `supabase.rpc()`. Every function checks the session token and the role first.
  What needs a secret or a file runs in edge functions (`supabase/functions/`): `account` (codes by email), `photos` (private photos),
  `push` (phone notifications), `read-prescription` and `learn-medicine` (Google Gemini).
  The functions follow the managers of the Level 2 architecture and the class diagram:
  `place_order` = BookingManager with the PrescriptionManager rules (up to 10 packs or 30 strips, photo for prescription
  medicines) and Fulfilment (pickup, delivery or shipping fee), `prescription_plan` = PrescriptionManager,
  `send_out`, `cancel_order` and `confirm_pickup` = ReservationManager,
  `expire_old` = ExpiryManager (runs every 5 minutes with pg_cron, expires pickup orders after 2 opening hours).
  The later migrations (003 to 048) add features on top and replace the older versions of these functions.
* **Database** (`supabase/migrations/001_schema.sql`): 17 tables. Row level security is on and there are no
  policies, so the browser can not read or change any table directly. Only the backend functions can.
  Passwords are hashed with bcrypt (pgcrypto).

### Orders: instant, pickup or delivery

`place_order` (migration 019) confirms an order at once and gives the patient a 4-digit code; nobody waits for the pharmacist.
The patient types the amount (up to 10 packs or 30 strips, and never more than the pharmacy has) and chooses:
* **Pick up**: show the code at the pharmacy within 2 hours, counted only while the pharmacy is open.
* **Delivery**: the pharmacy's fee is added (each pharmacy delivers within its own distance, 7 km by default), the patient pays
  cash at the door and gives the code to the delivery person.

The pharmacist sees deliveries and pickups, sends a delivery out (`send_out`), can cancel an order with a reason
(`cancel_order`), and closes each order with the patient's code (`confirm_pickup`). Prescription medicines still need the
photo, and the pharmacist checks the paper prescription before giving the medicine.

### Two cities and shipping between governorates (US-37 to US-41)

Migration `028_cities_and_governorates.sql` adds the table `governorates` (Alexandria and Cairo are full cities, the others
have demo pharmacies) and a governorate for every pharmacy. Migration `029_search_beyond_the_city.sql`:
* `search_medicine` keeps "All the city" inside the patient's city. When nobody near has the medicine it returns the
  pharmacist's suggestion (same active ingredient and strength near you), the same medicine farther away nearest first
  (`farther`, with `ship_fee` and `ship_days` for other governorates) and other strengths (the doctor must agree).
* Shipping fee: 25 EGP + 0.25 EGP a km, rounded up to 5, at least 40 EGP; 1 day up to 120 km, 2 days up to 300 km, else 3.
  `place_order` takes `p_fulfil = 'shipping'` only for a pharmacy in another governorate; `send_out` hands it to the courier.
* `prescription_plan` plans the city first, then the medicines outside it (the pharmacist's suggestion first, then the
  nearest pharmacies with shipping), and turns on an alert for anywhere in Egypt for a medicine found nowhere.
* `lookup_hint` gives the active ingredient of a medicine the web lookup could not confirm, and the medicines in our list
  with the same ingredient.
Demo data: Mixtard 30 and Marevan are out in all of Alexandria but found in Damanhour, Tanta, Kafr El Sheikh, Mansoura and Cairo.

### Prescription reading

The edge function `supabase/functions/read-prescription` sends the prescription photo to Google Gemini with our
catalog and gets back the medicines and their catalog ids. The patient agrees first, and Mawjood does not store this photo. The patient checks the list,
then `prescription_plan` (migration `017_prescription.sql`) finds the nearest pharmacy that has everything, or the
fewest pharmacies that together have it (and, when that pharmacy is far, the nearest pharmacy for each medicine),
and for missing medicines the same active ingredient and strength.
The Gemini key is an Edge Function secret (`GEMINI_API_KEY`), never in the browser. A patient can read 20 photos a day.

### Load test (NFR-1)

500 searches sent at the same time to the live backend: 0 failed, p95 about 1 second (100% under 2 s) when the
server is warm; the first burst after the free server sleeps had p95 2.5 s. In the database a search takes about 5 ms.

### Medicine safety

* An alternative has the same active ingredient, strength, way of use and kind of release (slow-release only with slow-release).
  Another strength is shown only with "ask your doctor".
* A medicine that came from the web can not be ordered or offered as an alternative until the admin has checked it.
* The rules for a pharmacist to check: `docs/pharmacist-check.md`. Where prices and photos come from: `docs/sources.md`.

### Privacy

Prescription and license photos are private files. A photo is deleted 30 days after the order closes, addresses after 30 days, and names are removed
from old searches after 90 days. The page `#/privacy` says it to the user in both languages, and every user can delete the account.

### What is still sample data

The 43 sample pharmacies (phones 010000000xx), their stock, the past searches and one report. The sample pharmacies answer by themselves.
There is no SMS: codes go by email.

## Run it yourself

1. Create a free Supabase project. In the SQL editor run `001_schema.sql`, `002_backend.sql` and `003_cron.sql`, then
   `supabase/seed/demo_data.sql`, then all the other files of `supabase/migrations/` in the order of their numbers
   (`004` to `048`). The seed must come before `004`, because the later files move and extend the demo data.
   Deploy the edge functions with JWT verification off, and add their secrets. Each part works only with its secret, the rest works without it:
   `account` (`MAIL_KEY` and `MAIL_FROM` from a free Brevo account: new accounts and password reset), `photos` (no secret),
   `push` (`VAPID_PUBLIC` and `VAPID_PRIVATE`, made by `node dev/push-keys.mjs`), `read-prescription` and `learn-medicine` (`GEMINI_API_KEY`).
2. Put your project URL and publishable key in `web/js/config.js`.
3. Serve the folder with any static server, for example `npx serve .`, and open `/web/`.

Without Supabase: `dev\start.cmd` starts a local database and the site (Windows, Node 20+, Postgres 16 or 17), emails are shown on
`http://localhost:8787/dev/inbox`, and `cd dev` then `npm test` runs all the tests on that database.

## Repository structure

```
web/                 the website (frontend)
  js/pages/          public.js, patient.js, prescription.js, pharmacist.js, admin.js, account.js, common.js
  js/i18n.js         Arabic version (right to left)
  sw.js, manifest.webmanifest, offline.html   installable app and phone notifications
supabase/functions/  account, photos, push, read-prescription, learn-medicine (edge functions)
supabase/migrations/ database schema, backend functions, cron job
supabase/seed/       demo data
dev/                 local server, local database, tests
prototype/           clickable prototype: 32 linked screens, one for every page
docs/diagrams/       architecture, class, DFD and sequence diagrams from the PM2 report
```

## Branches

`anas-mohamed` is my branch (one branch per team member, I am the only member). Work is done there and
merged into `main`, which GitHub Pages publishes.
