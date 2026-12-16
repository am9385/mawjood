-- 011: official price of each medicine (filled from research, with the source and the year)
alter table public.medicines add column if not exists price numeric(10,2), add column if not exists price_pack text,
  add column if not exists price_year text, add column if not exists price_source text;
