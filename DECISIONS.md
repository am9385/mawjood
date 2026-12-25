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
