# Mawjood (موجود): guide for Claude Code

A website that finds a scarce medicine in the nearest pharmacy (Alexandria and Cairo) and orders it with a 4-digit code.
Owner: Anas Mohamed (works alone). It started as the CSE251 course project and is now being developed further.
Read `README.md` for the features, the order rules and the fees. This file is what the README does not say.

## Talk to the owner
- Egyptian Arabic, technical terms in English. Short and clear. Code, comments and commit messages in simple English.
- Never type his passwords or ask for keys in the chat. Never enable anything that costs money (Supabase and Gemini are on free plans).

## State on 25 December 2026
- The course version was submitted at commit `a792abf` (main = anas-mohamed). PM1, PM2, the bonus report and the video are done.
- The plan and its state are also on the private Trello board "Mawjood | موجود". The repository is public: never write the name of a pharmacy or a person in it.
- The live database has migrations 001 to 033, and one fix from 25 December 2026 with the owner's yes: `login_needs_password` (only the password check of `login`; 049 has the same check). Edge functions live: `read-prescription`, `learn-medicine`.
- Phases 0 to 4B of `ROADMAP.md` are done on `dev` only (4B.3 and the [OWNER] items are blocked): migrations 034 to 052 and the functions `account`, `photos`, `push` are **not live**.
  The steps of the launch are in `docs/launch.md`. Read the end of `PROGRESS.md` for what the owner must do first. Choices already made are in `DECISIONS.md`.
- **The teacher may still be grading the live site.** Until the owner says the grade is out:
  - work on the branch `dev`; do not push to `main` or `anas-mohamed` (GitHub Pages publishes `main`);
  - do not apply migrations, deploy functions or change data on the live Supabase project. Use the local copy below.

## Run it locally (nothing live is touched)
On this computer (Windows) everything is ready. Mawjood has its own Postgres 17 cluster in `%USERPROFILE%\mawjood-pgdata`,
port 5434, no password, only reachable from this computer. Do not touch `pgdata17`: it belongs to another project.
```
dev\start.cmd           starts Postgres and the site: http://localhost:8787/web/   (Ctrl+C stops the site)
dev\start.cmd reset     the same, after rebuilding the local database from the migrations and the seed
dev\stop.cmd            stops Postgres
```
- Run `start.cmd` in the background, because it keeps running. To only rebuild the database: `dev\start.cmd reset dbonly`.
- On another computer: Node 20+, Postgres 16 or 17, set `PGPORT` / `PGUSER` / `PGPASSWORD`, then in `dev`: `npm install`, `npm run db`, `npm start`.
- Tests: `cd dev` then `npm test` (the database must run). Every test is rolled back. Emails with codes: http://localhost:8787/dev/inbox
- Photos and the notification keys of the local copy are in `dev/storage` (not in git).
- pg_cron does nothing locally: run `select public.expire_old()` by hand. The AI functions answer with an error message locally.
- Local accounts: patient 01000000001, pharmacist 01000000002, admin 01000000003, password `Mawjood2026` (seed data).
  The live admin password is different and only the owner knows it.

## How the code works
- `web/`: plain HTML, CSS and JavaScript modules, no build step. `js/app.js` is the router (hash routes, `ROUTES`, `MENUS`),
  `js/pages/*.js` one file per user type, `js/api.js` is the only file that calls the backend, `js/i18n.js` has the Arabic text.
- Backend = Postgres functions called with `rpc()`. The tables have row level security and **no policies**, so the browser
  can only call functions. `supabase/functions/*/core.js` has the logic of an edge function, and the local server and the tests run the same file.
  There is no Supabase Auth: `login()` makes a token in `sessions` (7 days), and every function
  gets it as `p_token`.
- A function is redefined by later migrations. The newest definition wins, so search all files before you edit:
  `grep -n "function public.NAME(" supabase/migrations/*.sql`. For example `place_order` and `search_medicine` are not in 002.

## Rules for changes
1. **Database**: never edit an old migration. Add the next number (`053_short_name.sql`). Test it with `dev\start.cmd reset dbonly`.
2. **New function**: `security definer set search_path = public, extensions`; start with `uid uuid := public._need(p_token, 'patient')` in declare
   (returns the user id; `_me` gives the whole user, any role); then `revoke all ... from public, anon, authenticated` and `grant execute ... to anon, authenticated`.
   Private helpers start with `_` and get no grant. If the arguments change, drop the old signature first.
3. **Frontend**: every import and link has the same `?v=N` (find it with `git grep -n "app.js?v=" web`). When any web file changes, raise the number
   everywhere in `web/`, or browsers mix old and new files (a test checks it). `esc()` every value put in HTML.
4. **Two languages**: every new visible text also needs its Arabic in `js/i18n.js` (tests check the fixed texts and the messages of the database). Check the page in Arabic (right to left) and on a phone width.
5. **Medicine safety**: an alternative must have the same active ingredient, strength, route (031) and kind of release (044). Another strength is shown
   only with the "ask your doctor" warning. Never let the AI invent a medicine, a dose or an active ingredient.
6. Try the change in the browser as every user type it touches before you say it is done. Say what you did not test.
7. Local commits on `dev` are allowed. Push, merge, live migrations and deletes need the owner's yes each time.

## What to work on
`ROADMAP.md` has every known problem in order and how to work: **item after item without waiting for the owner**, with the decisions already made.
Follow "How to work" there exactly, also after the conversation is compacted: re-read it, then continue from the first box without a tick or `BLOCKED:`.
New problems you find go into the right phase as "Read" or "Proved", and are done in their turn.
