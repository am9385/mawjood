-- 013: real photos of each medicine pack (image URLs, front first) and the admin can set photos and the price
alter table public.medicines add column if not exists images jsonb not null default '[]'::jsonb;
-- save_medicine gets p_images, p_price, p_price_pack (see the applied version in the database; same body as 009 plus these fields)
