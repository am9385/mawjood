# Decisions

Choices made while working through `ROADMAP.md` without asking. The owner can change any of them.

## 1.1 Email codes
- **Sender: Brevo**, because it is free (300 emails a day) and needs only a confirmed sender address, not a domain. It is one small file
  (`supabase/functions/account/mailer.js`); another service means changing that file only. Secrets: `MAIL_KEY`, `MAIL_FROM`.
- One email can be used by more than one account (a pharmacist who is also a patient). The phone stays the login name.
- A password reset works only with a **confirmed** email. An old account without one must log in and add it first; "forgot password" gives the same
  answer for every number, so nobody can find out which phones have accounts.
- An old account without an email is asked at login. This is a gate in the pages, not in the database. If the server can not send emails yet,
  the user can continue without one, so nobody is locked out.
- A phone number that was registered but never opened with a code can be registered again (a typing mistake in the email must not block the number).
- The phone inbox page (`#/phone`) stays only for the shared demo numbers 01000000000 to 01000000099. Old messages of real phones are deleted.

## 1.2 Limits of the codes
- 5 wrong tries per code, one new code a minute, 5 an hour and 10 a day, counted per phone **and** per email address.
- An unknown phone in "forgot password" is counted in the same way, so its answers are the same as those of a real account.

## 1.4 The code of a pharmacist
- A free service can check an **email**, not a phone. So the phone of a pharmacist is not proved by a code. The admin should call the phone of the
  pharmacy before pressing Approve. The admin does not see a registration before its email is confirmed.

## 1.5 Limits of reports
- One open report per patient, pharmacy and medicine; it can be sent again after the admin closed the first one. Also at most 10 reports a day per patient.
- The old rule stays: 3 reports confirmed by the admin in 30 days hide a pharmacy.

## 2.1 Stock and orders
- The stock numbers mean **free to sell**: the amount of open orders is already taken out. The pharmacist sees "Held for orders" next to it.
- A strip order uses loose strips first, then opens a pack. When the order is cancelled, the pack counts as whole again.
- "Available" and "Low" now need an amount above 0. Old rows that said available with 0 become "Out of stock" (there are none in the sample data).
- When an order takes the last piece, the medicine becomes "Out of stock" by itself, and comes back if the order is cancelled. If the pharmacist wrote
  "Out of stock" himself, a cancelled order does not open it again.
- When the pharmacist cancels an order he can say that the medicine is not there; then nothing goes back to the stock.
- An order does not refresh the "last update" date: only the pharmacist confirms the stock.
- A patient can have at most 20 open orders, because every order now holds real packs.

## 2.2 Price of an order
- The order keeps the price of the medicine at the moment it was made. Old orders got the price of the day of the migration.

## 2.7 Delivery without a place
- Refused by the database. The site always sends the place, so patients do not see this message in normal use.

## 2.4 Late orders
- Late = a delivery 3 days after it left the pharmacy, a shipment 5 days after its promised days. The admin sees both phone numbers under "Reports".
- When an order ends by itself, the patient and the pharmacist both get a message, and the amount goes back to the stock.

## 2.8 Saved place
- Any place in Egypt can be saved, not only the two cities: search beyond the city already works for the other governorates.

## 2.5 Opening times
- The 2 hours of a pickup count only while the pharmacy is open. Example: order at 1 AM, the pharmacy closes at 2 AM and opens at 9 AM: pick it up before 10 AM.
- A closed pharmacy still takes orders. The patient sees "Closed now, opens ..." before the order. The search order stays by distance.
- The night after midnight belongs to the day before: with Friday off, Thursday night until 2 AM is still open.
- Closing time before or equal to the opening time means after midnight. The same time twice means 24 hours. All times are on the clock of Egypt, with summer time.
- A change of the times does not move the orders that are already made. An old text that we can not read keeps the old rule (2 hours on the clock).

## 2.6 Rejected pharmacy
- The same account corrects everything and sends it again. The admin sees the earlier reason. The old license photo can stay if it was right.

## 3.1 Medicines that are not checked yet
- The patient sees the medicine, the pharmacies that have it and their phone, but no order button. The database refuses the order too.
- Nothing is suggested instead of it either, because its active ingredient is not checked. "Tell me when it is back" waits until the admin checked it.
- "Save" in the admin's medicine window means checked (as before).

## 3.2 Private photos
- The files go to a private bucket ("private", no policies). The browser gets only the number of a photo; the edge function "photos" gives a link of 5 minutes after the database said yes.
- Who sees a prescription: the patient who sent it and the pharmacy of the order. The admin does not. Who sees a license: the admin and its owner.
- Deleted: 30 days after the order closed (when one photo is used for several orders, after the last one), a license 90 days after the rejection, a photo that was never used after 1 day.
- Only JPG, PNG and WebP up to 3 MB, and the first bytes must match the type. 30 photos a day for one user.
- Old photos in the database move to the bucket by themselves, a few at a time. The sample licenses are drawings (SVG) and stay in the database.
- On the live server the clean-up runs every hour with pg_cron and pg_net (both free). The local copy has no pg_net, so that part was never run.

## 3.3 Privacy page, consent, deleting an account
- Times: address of an order 30 days after it closed; name and exact place of a search 90 days; notifications 90 days; codes 7 days. The database does it once an hour. The page and the database must be changed together.
- A new account needs the tick "I agree". There is no way to make an account on the site without it, so the date of the account is the date of the agreement. Old accounts did not tick it.
- The photo of a prescription goes to Gemini only after the patient agreed (saved in the database, checked there too). The page says openly that on the free plan Google may keep and look at the photo.
- Deleting an account needs the password and no open orders. The orders stay without a name, because the pharmacy (or the patient, when a pharmacy goes) still needs its history. The phone number is free again at once.
- The admin and the shared demo accounts can not be deleted.
- Log out also clears the address, the place, the last search and the prescription photo from this phone.
- `CONTACT` in web/js/config.js is empty: the owner chooses an email or phone for questions about data, and the page shows it.

## 3.6 Slow-release medicines
- A medicine counts as slow-release when its name has XR, SR, MR, CR, ER, XL, PR, LA, Retard or Chrono, or its pack says modified / extended / sustained / prolonged / controlled release. Slow is compared only with slow, normal only with normal, also in "another strength".
- "Gastro-resistant" is not slow-release: it stays comparable. The pharmacist is asked about these rules in docs/pharmacist-check.md.

## 4.1 Notifications on the phone
- Web push with our own keys (VAPID), no outside account and no cost. The encryption is written with WebCrypto and checked with the example of RFC 8291.
- The text on the lock screen never has the name of a medicine or a patient. It says what happened, and the page has the details.
- Sent: new order (pharmacy), available again, on the way, confirmed by the pharmacy, cancelled or ended, answer to a registration. Not sent: messages that come right after the user's own click.
- Each message is sent once. When a push server is sick the message is only on the Notifications page (no second try).
- Log out turns notifications off for that phone. 5 phones for one user.
- On the live server the database calls the function with pg_net after a new message. The local server looks every 3 seconds.
- Without the two keys the button does not show, and everything else works as before.

## 4.2 Installable app
- Only one page is stored on the phone: offline.html ("no internet"). Stock, orders and code always come from the internet, so nobody orders from old data and nobody stays on an old version.
- The installed app is Arabic by name and opens the same site. "Add to the home screen" is on the page "My account" (Chrome), and as a hint for the iPhone.
- When offline.html changes, the number in web/sw.js (mawjood-1) goes up.

## 4.3 The demo switch
- One switch on the admin page "System". It is on after migration 046, so nothing changes until the admin turns it off.
- Off: the sample pharmacies (phones 010000000xx) are hidden, the shared patient and pharmacist can not log in, the robots stop, the demo inbox and the demo box on the home page are gone. The admin account still works.
- Turning it off ends the open orders between a real person and the demo, with a message. It deletes nothing, and turning it on brings back only what the switch hid.
- While it is on, sample and real pharmacies show together. So it must be off before the first real patient (roadmap 5).
- Searches of the demo days stay in the shortage report of their month.

## 4.5 Errors and usage
- Logged: database errors that are not our own sentences, functions that answer 500, and mistakes in our JavaScript. Not logged: a wrong password, "not enough stock", no internet.
- The user sees "Something went wrong on our side" in place of the raw English database text.
- One row for one kind of error on one day, with a counter: no user, phones and ids are removed, 200 kinds a day at most, 30 days. No outside service.
- Usage: day, week, month. The demo accounts and orders at sample pharmacies are not counted, so on the local copy the numbers stay 0 until a new account searches.
- A page that answers late is stopped and never draws over the next page (a problem this log found in its first minute).

## 4.7 The stock file of a pharmacy program
- The matching is in the browser (`web/js/stockfile.js`), so the rest of the pharmacy's list (other products, prices) never leaves the computer of the pharmacist.
- A row is ticked alone only when the name, strength, form and kind of release agree. Unknown words, a missing strength or an unclear form: shown without a tick.
- Two possible medicines ("Concor 10 tab": 10 mg or 10 tablets?) are not guessed. A minus or a text as the quantity is left out and shown.
- Rows of the same medicine (batches, old and new price) are added together. A part of a pack becomes strips when the medicine is sold in strips.
- Less than 3 packs is "Low". A medicine that is not in the file is not changed: a missing row does not prove that it is out of stock.

## 4B.1 Second review
- An alternative needs a written dose on both sides (mg, mcg, IU, %, ...). "21 tablets", "Combination" or "15 g" of a cream is the size of the pack, so these medicines get no alternative at all.
- Only known forms count as "by mouth". An ampoule, a solution, a nebuliser liquid and any new form fit only the same form. Missing a possible alternative is better than a wrong one.
- One database function (`_same_medicine`) now decides this for the search and for the prescription.
- The file of a pharmacy program counts the shelf, so the amount held for open orders (also those on the way) is taken out of it. Our own template asks for what is free to sell, so nothing is taken out there.
- When the whole amount is held, the medicine leaves the search, and a cancelled order brings it back.
- The email of an account can be added once. Changing a confirmed email is not possible yet; it would need the password and a code to the old address.
- Known and accepted: the limits of the codes are per account and per address, not for the whole site, so many fake accounts could use up the 300 free emails of a day. A photo that was
  uploaded more than a day ago and is used in an order in the same second as the clean-up can be lost; then the patient sends it again.

## 4B.2 Rehearsal of the live update
- It is a test (`dev/tests/update.test.mjs`), so every new migration is tried on old data too. It uses its own database `mawjood_rehearsal` and drops it at the end.
- Orders that were open before the update take their amount out of the stock (050), the oldest first. If a pharmacist had already lowered the number by hand, the site shows a little less than the shelf has; that is safer than selling a pack twice.
- An old order that needs more than the stock has holds nothing. It can still be finished or cancelled.
- A delivery that was not sent for more than 24 hours (shipping 48) ends at the first clean-up after the update, with a message to both sides.

## 4B.4 The launch
- The functions go first (the old pages do not call them), then all migrations in one transaction, then the pages at once. The old pages with the new database can not register, reset a password or send a prescription, so the gap must be a few minutes.
- The backup is `pg_dump` of the schema `public`, because the free plan has no automatic backup. Going back to it loses every order made after it, so a small problem is fixed with a new migration.
- The migrations 042 and 045 have the address of the live project inside. On a test project they are copied with the other address first, or the test would call the live functions.

## 4B.5 Load test
- The test is a script and not a part of `npm test`, because its numbers depend on the computer. The rules behind the fixes are in `dev/tests/speed.test.mjs`.
- 20 people without a pause through 10 connections is far more than the first months. The local computer is faster than the free plan, so read the numbers as before / after and not as a promise.
- The clean-up of old names takes at most 5,000 searches and 5,000 messages an hour. After a very long history the names go a few hours later than day 90, and no user waits for it.
- Left as it is: the list of all medicines goes to the browser in one piece (1.2 MB with 3,000 medicines, about 0.1 MB with the 225 of today). Pages or a search on the server are worth it only above about 1,000 medicines.

## 4B.6 The switch for photos of other sites
- Hidden means that the links leave `medicines.images` and wait in the private table `hidden_photos`. So no function can send them by mistake, also a function written later. Hiding them only in the browser would still send the links.
- It is on (photos shown) after the migration, because the permission question is still open. The owner turns it off.
- A photo that the admin uploaded (`data:`) is ours and always shows. Every web link counts as another site.

## 4B.7 Matching of stock files
- A number that can be another strength is not even shown as a question. A missed row costs the pharmacist one line of typing; a wrong strength can hurt a patient.
- One exception stays a question without a tick: the number is right but the liquid is not written ("Cetal 250 mg" can be the syrup of 250 mg/5 ml).
- "10 tab" alone is never read as 10 mg. Effervescent is never matched with a normal tablet.
- When a report has the amount of the books and the counted amount, the counted one is used.
- A row without a name belongs to the medicine above it only when the file has a column for the batch or the expiry date and that cell is filled. Subtotals have none, so they are not added.

## 4B.8 Found in the full walk
- Changing a medicine for one with another pack size keeps the number of tablets, rounded to whole packs, and the page asks the patient to check the amount.
  When the tablets can not be counted (syrup), the number of packs stays and the page asks too.
- A name typed with a strength is matched in the browser with the same strict rules as the stock file. Exactly that strength is found, or nothing: another strength is never opened.
