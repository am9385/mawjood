-- 025: an index of medicine names seen on dwaprices.com pages (each page lists the medicines with the same active ingredient
-- and others from the same company). It grows every time learn-medicine reads a page, so new names are found without any AI.
create table if not exists public.web_pages (
  id      int primary key,               -- dwaprices.com med.php?id=
  name_en text not null,
  name_ar text,
  seen_at timestamptz not null default now()
);
alter table public.web_pages enable row level security;
create index if not exists web_pages_en on public.web_pages (lower(name_en) text_pattern_ops);

create or replace function public.learn_index(p_rows jsonb)
returns int language sql security definer set search_path = public as $$
  with r as (
    insert into public.web_pages (id, name_en, name_ar)
    select distinct on ((x->>'id')::int) (x->>'id')::int, left(x->>'en', 120), nullif(left(x->>'ar', 120), '')
      from jsonb_array_elements(coalesce(p_rows, '[]')) x
     where (x->>'id') ~ '^\d+$' and coalesce(x->>'en', '') <> ''
    on conflict (id) do update set name_en = excluded.name_en, name_ar = coalesce(excluded.name_ar, web_pages.name_ar), seen_at = now()
    returning 1)
  select count(*)::int from r;
$$;
revoke all on function public.learn_index(jsonb) from public, anon, authenticated;
grant execute on function public.learn_index(jsonb) to service_role;

create or replace function public.learn_find(p_query text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'en', name_en, 'ar', name_ar)), '[]') from (
    select id, name_en, name_ar from public.web_pages
     where lower(name_en) like lower(trim(p_query)) || '%' or name_ar like trim(p_query) || '%'
        or lower(name_en) like '%' || lower(trim(p_query)) || '%'
     order by (lower(name_en) like lower(trim(p_query)) || '%' or name_ar like trim(p_query) || '%') desc,
              (name_en ~* '(tab|cap)') desc, length(name_en)
     limit 8) x;
$$;
revoke all on function public.learn_find(text) from public, anon, authenticated;
grant execute on function public.learn_find(text) to service_role;

-- the admin can fill the index from the pages of the medicines already in the catalog
create or replace function public.learn_seed_pages(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return (select coalesce(jsonb_agg(distinct price_source), '[]') from public.medicines where price_source like '%dwaprices.com/med.php?id=%');
end $$;
revoke all on function public.learn_seed_pages(text) from public, anon, authenticated;
grant execute on function public.learn_seed_pages(text) to service_role;
