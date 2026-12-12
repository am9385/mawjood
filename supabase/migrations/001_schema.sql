-- Mawjood database schema
-- Tables follow the class diagram and the data stores of the DFD (D1 Reservation Data, D2 Stock Data,
-- D3 Medicine Catalog, D4 Prescription Photos). Row level security is ON and there are no policies,
-- so the browser can not read or write any table directly. All access goes through the backend
-- functions in 002_backend.sql (security definer), which check the session and the role.

create extension if not exists pgcrypto with schema extensions;

create table public.users (
  id            uuid primary key default gen_random_uuid(),
  full_name     text not null,
  phone         text not null unique check (phone ~ '^01[0-9]{9}$'),
  area          text,
  role          text not null check (role in ('patient', 'pharmacist', 'admin')),
  pass_hash     text not null,
  phone_verified boolean not null default false,
  failed_logins int not null default 0,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);

create table public.sessions (
  token      text primary key,
  user_id    uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

-- codes sent by the SMS Gateway (1.2, 1.3, 2.5 - 2.7)
create table public.sms_codes (
  id         bigint generated always as identity primary key,
  phone      text not null,
  code       text not null,
  purpose    text not null check (purpose in ('verify', 'reset')),
  used       boolean not null default false,
  created_at timestamptz not null default now()
);

-- what the SMS Gateway would deliver (demo outbox, shown in the app)
create table public.sms_outbox (
  id         bigint generated always as identity primary key,
  phone      text not null,
  body       text not null,
  created_at timestamptz not null default now()
);

create table public.pharmacies (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null unique references public.users(id) on delete cascade,
  name          text not null,
  address       text not null,
  phone         text not null,
  working_hours text not null,
  area          text not null,
  lat           double precision not null,
  lng           double precision not null,
  license_image text,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'hidden')),
  reject_reason text,
  created_at    timestamptz not null default now()
);

-- D3 Medicine Catalog
create table public.medicines (
  id                bigint generated always as identity primary key,
  trade_name        text not null,
  active_ingredient text not null,
  strength          text not null,
  form              text not null,
  rx_only           boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (trade_name, strength, form)
);

-- D2 Stock Data
create table public.stock (
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  medicine_id bigint not null references public.medicines(id) on delete cascade,
  status      text not null check (status in ('available', 'low', 'out')),
  quantity    int not null default 0 check (quantity >= 0),
  updated_at  timestamptz not null default now(),
  primary key (pharmacy_id, medicine_id)
);

-- search log (6.3), used by Analyze Local Demand (16) and the Shortage Report (20)
create table public.searches (
  id          bigint generated always as identity primary key,
  patient_id  uuid references public.users(id) on delete set null,
  medicine_id bigint references public.medicines(id) on delete set null,
  query       text not null,
  area        text,
  lat         double precision,
  lng         double precision,
  found       boolean not null,
  created_at  timestamptz not null default now()
);

-- D4 Prescription Photos
create table public.prescription_photos (
  id          uuid primary key default gen_random_uuid(),
  image       text not null,
  uploaded_at timestamptz not null default now()
);

-- D1 Reservation Data
create table public.reservations (
  id            uuid primary key default gen_random_uuid(),
  patient_id    uuid not null references public.users(id) on delete cascade,
  pharmacy_id   uuid not null references public.pharmacies(id) on delete cascade,
  medicine_id   bigint not null references public.medicines(id),
  packs         int not null check (packs between 1 and 3),
  status        text not null default 'waiting'
                check (status in ('waiting', 'accepted', 'rejected', 'picked_up', 'expired', 'cancelled')),
  photo_id      uuid references public.prescription_photos(id),
  reject_reason text,
  pickup_code   text,
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  closed_at     timestamptz
);

create table public.alerts (
  id          bigint generated always as identity primary key,
  patient_id  uuid not null references public.users(id) on delete cascade,
  medicine_id bigint not null references public.medicines(id) on delete cascade,
  lat         double precision not null,
  lng         double precision not null,
  radius_km   numeric not null default 5,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '30 days',
  sent_at     timestamptz
);

-- what the Notification Service would push to the phone (in-app notifications)
create table public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.users(id) on delete cascade,
  title      text not null,
  body       text not null,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.wrong_stock_reports (
  id          bigint generated always as identity primary key,
  patient_id  uuid not null references public.users(id) on delete cascade,
  pharmacy_id uuid not null references public.pharmacies(id) on delete cascade,
  medicine_id bigint references public.medicines(id) on delete set null,
  note        text,
  status      text not null default 'open' check (status in ('open', 'confirmed', 'dismissed')),
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz
);

create index on public.reservations (pharmacy_id, status);
create index on public.reservations (patient_id);
create index on public.searches (created_at);
create index on public.stock (medicine_id);
create index on public.alerts (medicine_id) where active;
create index on public.notifications (user_id);

do $$
declare t text;
begin
  foreach t in array array['users','sessions','sms_codes','sms_outbox','pharmacies','medicines','stock','searches',
                           'prescription_photos','reservations','alerts','notifications','wrong_stock_reports']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
