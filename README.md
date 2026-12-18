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
Student: **Anas Mohamed (22101300)**. I worked on this project alone.

| | Link |
|---|---|
| Website | https://am9385.github.io/mawjood/web/ |
| Clickable prototype | https://am9385.github.io/mawjood/prototype/ |
| Demo video | (link added after recording) |

## Demo accounts

All demo accounts use the password `Mawjood2026`.

| User type | Phone | What to try |
|---|---|---|
| Patient | 01000000001 | Search "Concor" in All Alexandria (found in many districts), "Augmentin" with 5 km (not found, alternatives, notify me) then All Alexandria (found in Abu Qir), reserve, my reservations |
| Pharmacist | 01000000002 | Accept / reject the reservation, confirm the pickup code, update stock, upload a stock file, local demand |
| Admin | 01000000003 | Approve "Nour Pharmacy", edit the catalog, confirm a wrong-stock report, shortage report of last month |

The admin has his own log in link: https://am9385.github.io/mawjood/web/admin/ (it opens `#/admin`).
Patients and pharmacists log in from the normal page, and an admin account is refused there.

You can also create a new patient account or register a new pharmacy from the home page.
There is no paid SMS service, so the verification and reset codes go to a demo phone page (`#/phone`), not to the form page.

## What each user type can do

| User type | Pages | Requirements (PM1 numbering) |
|---|---|---|
| Visitor | Home, Log in, Create account + phone code, Forgot password, Register a pharmacy | 1, 2, 4 |
| Patient | Search (list and map, outdated label, alternatives, notify me, report wrong stock, exact current location), Order a prescription (photo read by AI, nearest pharmacy with everything, alternatives), reserve packs or single strips, My reservations, Notifications. Every page in English or Arabic | 6, 7, 8, 9, 10, 15, 17, 19.1 |
| Pharmacist | Reservations (accept, reject with reason, confirm pickup), Stock, Upload file (Excel / CSV), Local demand, Notifications | 11, 12, 13, 14, 15, 16 |
| Admin | Pharmacies (license check), Catalog, Wrong-stock reports, Shortage report (PDF) | 5, 18, 19, 20 |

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
  The functions follow the managers of the Level 2 architecture and the class diagram:
  `reserve` = BookingManager + PrescriptionManager rules (1 to 3 packs, photo for prescription medicines),
  `decide` = ReservationManager with AcceptDecision / RejectDecision (pickup code or reason),
  `expire_old` = ExpiryManager (runs every 5 minutes with pg_cron, expires reservations after 2 hours).
* **Database** (`supabase/migrations/001_schema.sql`): 17 tables. Row level security is on and there are no
  policies, so the browser can not read or change any table directly. Only the backend functions can.
  Passwords are hashed with bcrypt (pgcrypto).

### Orders: instant, pickup or delivery

`place_order` (migration 019) confirms an order at once and gives the patient a 4-digit code; nobody waits for the pharmacist.
The patient types the amount (up to 10 packs or 30 strips, and never more than the pharmacy has) and chooses:
* **Pick up**: show the code at the pharmacy within 2 hours.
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
catalog and gets back the medicines and their catalog ids. The photo is not stored. The patient checks the list,
then `prescription_plan` (migration `017_prescription.sql`) finds the nearest pharmacy that has everything, or the
fewest pharmacies that together have it (and, when that pharmacy is far, the nearest pharmacy for each medicine),
and for missing medicines the same active ingredient and strength.
The Gemini key is an Edge Function secret (`GEMINI_API_KEY`), never in the browser. A patient can read 20 photos a day.

### Load test (NFR-1)

500 searches sent at the same time to the live backend: 0 failed, p95 about 1 second (100% under 2 s) when the
server is warm; the first burst after the free server sleeps had p95 2.5 s. In the database a search takes about 5 ms.

### Things that are simulated in this student version

* **SMS Gateway**: the codes and the rejection reason are saved in the `sms_outbox` table and shown in a
  "Demo SMS inbox" box on the verify and forgot-password pages, because a real SMS provider costs money.
* **Notification Service**: push notifications are saved in the `notifications` table and shown on the
  Notifications page of each user.
* Stock, past searches and one report in `supabase/seed/demo_data.sql` are sample data for the demo.
* Because the SMS is shown in the demo inbox, the passwords of the shared demo accounts (01000000001 to 01000000009)
  can not be reset. Password reset works for any account you create yourself.

## Run it yourself

1. Create a free Supabase project and run, in the SQL editor, `001_schema.sql`, `002_backend.sql`,
   `003_cron.sql`, then `supabase/seed/demo_data.sql`, then `004_arabic_names.sql`, `005_demo_safety.sql`,
   `006_alexandria.sql` (moves the sample data to Alexandria and adds a pharmacy in every district) and
   `007_demo_fresh_stock.sql` (keeps the sample stock times recent, demo only), `008_catalog.sql` (the medicine catalog in 19 categories,
   with Arabic names, stocked in every sample pharmacy) `009_catalog_admin.sql` (category and Arabic name in the admin catalog), `010`-`013` (sample pharmacies answer by themselves,
   prices and photos columns) and `014_photos_prices_more.sql` (217 medicines on the Egyptian market with their official price,
   checked on 16 Dec 2026 at dwaprices.com, and real pack photos from dwaprices.com and chefaa.com), `015`, `016_strips.sql` (single strips)
   `017_prescription.sql`, `018_closer_and_indexes.sql` and `019`-`022` (instant orders with pickup or delivery). Deploy `supabase/functions/read-prescription` and add the `GEMINI_API_KEY` secret.
2. Put your project URL and publishable key in `web/js/config.js`.
3. Serve the folder with any static server, for example `npx serve .`, and open `/web/`.

## Repository structure

```
web/                 the website (frontend)
  js/pages/          public.js, patient.js, prescription.js, pharmacist.js, admin.js, common.js
  js/i18n.js         Arabic version (right to left)
supabase/functions/ read-prescription (edge function)
supabase/migrations/ database schema, backend functions, cron job
supabase/seed/       demo data
prototype/           clickable low-fidelity prototype (made before the website)
docs/diagrams/       architecture, class, DFD and sequence diagrams from the PM2 report
```

## Branches

`anas-mohamed` is my branch (one branch per team member, I am the only member). Work is done there and
merged into `main`, which GitHub Pages publishes.
