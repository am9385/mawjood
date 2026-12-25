# Mawjood roadmap

The work plan after the course version (commit `a792abf`). Work from top to bottom, **one item at a time**.
"Proved" = reproduced on a local copy on 25 December 2026. "Read" = seen in the code, not tried yet: confirm it first.

## How to work: do not stop between items
The owner asked (25 December 2026) for all the work to be done without waiting for him. So **do not ask and do not wait**; go to the next item
as soon as one is finished. For every item:
1. Read the newest version of the functions and pages it touches, and reproduce the problem locally.
2. If the item has a decision, use the one written here. If something else is open, take the safest simple choice and write it in `DECISIONS.md`.
3. Write a test that fails, then the change (new migration number, English and Arabic text, `?v=` raised in all files).
4. Run **all** tests. Try it in the browser as every user type it touches, in Arabic and on a phone width.
5. Tick the box, add 2 or 3 lines to `PROGRESS.md` (Egyptian Arabic: what changed, how to try it, what was not tested), and make one local
   commit on `dev`. The owner allowed local commits on `dev`.
6. Go to the next item.

**If an item is blocked** (3 honest tries, or it needs a key, money or a person): do every part that is possible, leave the box empty, write `BLOCKED:` and
the reason under it, and go on. Never tick a box for work that is not done and tested, never weaken or skip a test to make it pass.

**These still need the owner's own yes, always:** `git push`, any change to `main` or `anas-mohamed`, anything on the live Supabase project, paid services,
new accounts, and deleting anything outside the local database `mawjood`. Items with **[OWNER]** are his: prepare what you can, then go on.

**Finished** = every item without [OWNER] in phases 0 to 4 is ticked or has a `BLOCKED:` line, all tests pass, and `PROGRESS.md` ends with a short summary:
what is done, what is blocked, what he must do, the decisions he should check.

## Phase 0: a safe base
- [x] **0.1 First run.** `dev\start.cmd`, one full order from the patient to the pharmacist (pickup and delivery), and the admin pages. Report what works.
- [x] **0.2 Automatic tests** in `dev/tests` with `node --test`, against the local database: login and lock, roles, order limits, prescription photo
  rule, pickup / delivery / shipping, expiry, alternatives (same ingredient, strength and route). One command: `npm test`.

## Phase 1: security (before any real user)
- [x] **1.1 Anybody can take over an account.** *Proved.* `request_reset` + `demo_sms_inbox(phone)` give the reset code of any phone without login.
  Only 01000000000 to 01000000009 are protected. The inbox must never show a code of a non-demo phone.
  **Decision:** verify by **email code** (free): add an email to the accounts, send through one small replaceable module (an edge function; the key is a
  secret the owner adds later), a fake sender locally. An account without an email must add one after login. Without a key on the server, sign-up and
  reset for real accounts say clearly that they are not available yet; they never show the code. The demo accounts keep working.
- [x] **1.2 Codes can be guessed.** *Proved:* 50 wrong codes in a row were accepted without a lock. Limit wrong tries per code (5), limit requests per phone
  (`request_reset` has no wait time), use `gen_random_bytes` and not `random()`, store a hash of the code.
- [x] **1.3 Old sessions survive a password reset.** *Proved.* `reset_password` must end all sessions of the user, as `change_password` ends the others.
- [x] **1.4 A pharmacist's phone is never verified.** *Read.* `register_pharmacy` saves `phone_verified = true` without a code.
- [x] **1.5 Wrong-stock reports have no limit.** *Proved:* one patient sent 20 reports at once. One open report per patient, pharmacy and medicine.
- [x] **1.6 Old Excel library.** `xlsx 0.18.5` has known problems (CVE-2023-30533, CVE-2024-22363). Use 0.20.2 or newer from cdn.sheetjs.com,
  and add `integrity` to the CDN scripts.
- [x] **1.7 Private helpers are open to the browser.** *Proved on 25 December 2026 (new).* 9 functions that start with `_` can be called by anybody, and an old
  version of `save_medicine` (9 arguments) is still there. Close the helpers, drop the old version, and test the rule for every function.

## Phase 2: correct orders
- [x] **2.1 Orders do not reduce the stock.** *Proved:* a pharmacy with 10 packs accepted 10 + 10 from two patients. Hold the amount in `place_order` with a row
  lock, give it back on cancel and expiry. Strips need a rule too (stock is saved in packs). **Decision:** for a medicine sold by the strip, count in strips
  (packs x strips in a pack + loose strips) and show the pharmacist both.
- [x] **2.2 The total of an old order changes when the price changes.** *Proved:* 200 became 400. Save the unit price on the order.
- [x] **2.3 Two open orders can have the same 4-digit code.** *Proved:* the pharmacist gets a database error and can not close either order.
  Make the code unique among the open orders of the pharmacy.
- [x] **2.4 Deliveries and shipments never end by themselves.** *Read.* If the pharmacy ignores one, it stays open for ever. **Decision:** not sent out in
  24 hours (delivery) or 48 hours (shipping): cancel, give the stock back, tell the patient. Already sent out: never close it alone; after 3 days (delivery)
  or ship days + 5 (shipping) show it to the admin as late.
- [x] **2.5 Working hours are only text.** *Read.* A pickup of 2 hours can start when the pharmacy is closed. Save real opening times and check them.
- [x] **2.6 A rejected pharmacist can not send a new license** with the same phone. *Read.* Let him correct and send again.
- [x] **2.7 A delivery without a location skips the distance check.** *Proved (new):* `place_order` with `p_lat = null` accepts any address for the smallest fee.
- [x] **2.8 A patient in Cairo can not save the place.** *Proved (new):* `save_location` says "This place is outside Alexandria", but the site covers Cairo too.
- [x] **2.9 In Arabic, choosing a district or a category does nothing.** *Proved (new):* the `<option>` tags have no `value`, so after the translation the page
  gets "حلوان" instead of "Helwan" and stops with an error. Also in the submitted version. Give every option its value.

## Phase 3: medicine safety and privacy
- [x] **3.1 Medicines learned from the web are visible before the admin checks them.** *Read.* The patient sees a small note
  ("Our team has not checked it yet"). **Decision:** patients can see it with the note, but nobody can
  order it and it is never suggested as an alternative before the admin checks it.
- [x] **3.2 Prescription photos of orders are kept for ever** inside the database. *Read.* Move them to private storage and delete them some time after the order
  closes. The same question for license images. **Decision:** delete order photos 30 days after the order closes and license images of rejected
  pharmacies after 90 days. Private Supabase Storage bucket, a local folder as its copy in `dev`.
- [x] **3.3 Privacy page and consent**: what is saved (phone, location, searches, prescription), why, how long, how to delete an account.
  The prescription photo goes to Google Gemini: the patient must know before he sends it.
- [ ] **3.4 [OWNER] A pharmacist checks** the alternatives rules and the warnings. This needs a real pharmacist, not an AI. Prepare a 1-page list of the rules with examples for him.
  BLOCKED: needs a real pharmacist. Ready for him: `docs/pharmacist-check.md` (9 rules with examples, 7 questions).
- [ ] **3.5 [OWNER] Right to use** the prices and photos that come from public web pages.
  BLOCKED: only the owner can ask for permission. Ready for him: `docs/sources.md` (numbers, options and the text of the request).
- [x] **3.6 A slow-release medicine is offered as "the same medicine".** *Proved:* Glucophage XR 1000 mg was suggested for the normal Glucophage 1000 mg, and the other way.
  The dose and the times of day are different, and a slow tablet must not be broken. **Decision:** a slow-release medicine (XR, SR, MR, CR, Retard, Chrono, or written on the pack) is only compared with slow-release ones.

## Phase 4: a product people use
- [x] **4.1 Real notifications** outside the site (web push is free), first for new orders at the pharmacy and for "it is available again".
- [x] **4.2 Installable app (PWA)**: icon, opens offline with a clear message.
- [x] **4.3 Demo mode apart from real data**: `_demo_autoreply`, `_demo_refresh_stock`, sample pharmacies and the demo inbox only where demo is on.
- [ ] **4.4 [OWNER] Easy stock for pharmacies**: the biggest risk of the product is old stock data. First talk to 3 to 5 real pharmacies.
  Prepare 8 short questions for that talk.
  BLOCKED: the talk needs the owner. Ready: `docs/pharmacy-plan.md` (steps, messages, how to decide), `docs/pharmacy-questions.md` and the papers in `docs/print`.
- [x] **4.5 Errors and usage**: a simple log of failed calls and the number of searches, orders and found / not found.
- [x] **4.6 Proved: small text and width problems** (found with a sweep of every page in both languages at 360 px): two admin texts and the picture
  descriptions have no Arabic; in English the page is 27 px wider than the phone when somebody is logged in (the header).
- [x] **4.7 Proved: the file of a pharmacy program was refused.** Only our own template could be uploaded, but the plan for the pharmacies depends on their own file.
  Find the columns, match the names, and show the result before saving. **Decision:** only a row whose name, strength, form and kind of release agree is ticked;
  a doubt waits for the pharmacist, and another strength is never matched.

## Phase 4B: before the first visit
Asked by the owner on 25 December 2026. For this phase he allowed commits on `dev` and `git push` of `dev` only.
- [x] **4B.1 A fresh review** of everything between `main` and `dev`: security, roles, medicine safety, orders and stock. Every problem gets a test that fails first, then the fix.
- [x] **4B.2 Rehearsal of the live update** on a separate local database: migrations 001 to 033, data like the real one (accounts, open orders, old photos), then 034 to the last.
  Nothing is lost and the old orders still work.
- [ ] **4B.3 `index.ts` of `account`, `photos` and `push` never ran in Deno.** Run them locally if Deno is here. If not, do not download it: `BLOCKED:`.
  BLOCKED: Deno is not on this computer. Done without it: the three real files run in Node with a stand-in for Deno and supabase-js (`dev/tests/entry.test.mjs`, 5 tests).
  Still not proved: the `npm:` import and the real Deno. The first real run is step 3 of `docs/launch.md`, on the test project.
- [ ] **4B.4 `docs/launch.md`**: the steps of the launch in order, how to check each one, and how to go back.
- [ ] **4B.5 Local load test** of search and orders, with written numbers. Fix what is slow.
- [ ] **4B.6 A switch for the admin that hides the medicine photos of other sites**, in case the permission (3.5) does not come. No photo is deleted.
- [ ] **4B.7 Ten different shapes of stock reports** through the upload. Fix every wrong match; a strength must never match another strength.
- [ ] **4B.8 A full walk** as patient, pharmacist and admin, Arabic and English, at 360 px, with a report of what was tried and what was not.

### Ideas that wait for the pharmacists (do not build before the visits, see `docs/pharmacy-plan.md`)
- The pharmacist answers "I have it / I do not have it" when somebody searches, for pharmacies without a program.
- A short list of 20 or 30 scarce medicines in place of the whole stock.

## Phase 5: launch [OWNER]: do not start any of this
- [ ] **5.1** The owner says the course grade is out.
- [ ] **5.2** A backup of the live database, then a second Supabase project for testing, then the new migrations there, then live. Each step with his yes.
- [ ] **5.3** Merge `dev` into `main`, check the live site as every user type, know how to go back.
- [ ] **5.4 TS-01**: load test and 5 real people trying it.

Before real pharmacies sell through the site, the owner asks a specialist about the Egyptian rules for selling and delivering medicines online.
