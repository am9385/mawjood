-- 020: the patient types the amount now: up to 10 packs or 30 strips (place_order also limits it to what the pharmacy has)
alter table public.reservations drop constraint if exists reservations_packs_check;
alter table public.reservations add constraint reservations_packs_check check (packs between 1 and 30);
