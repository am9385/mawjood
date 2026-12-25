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
