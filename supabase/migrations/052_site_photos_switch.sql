-- 4B.6: one switch on the page "System" that hides the medicine photos of other sites, in case they do not give the permission (docs/sources.md).
-- It is on (shown) after this migration, so nothing changes. Hidden: the links leave the column "images", so no page and no function can send them.
-- Nothing is deleted: the full list in its order waits in hidden_photos. The photos that the admin uploaded always show.
create table public.hidden_photos (
  medicine_id bigint primary key references public.medicines(id) on delete cascade deferrable initially deferred,   -- a new medicine writes here first
  images jsonb not null
);
alter table public.hidden_photos enable row level security;
revoke all on public.hidden_photos from public, anon, authenticated;
insert into public.settings (key, value) values ('site_photos', 'true') on conflict (key) do nothing;

create function public._site_photos() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'true'::jsonb from public.settings where key = 'site_photos'), true)
$$;
create function public._other_site(p_url text) returns boolean language sql immutable as $$ select p_url ~* '^\s*(https?:)?//' $$;

-- while hidden, every new list of photos is kept in full and only our own photos stay visible
create function public._hide_site_photos() returns trigger language plpgsql security definer set search_path = public as $$
declare kept jsonb;
begin
  if public._site_photos() or not exists (select 1 from jsonb_array_elements_text(new.images) u where public._other_site(u)) then return new; end if;
  select images into kept from public.hidden_photos where medicine_id = new.id;
  kept := coalesce(kept, '[]') || (select coalesce(jsonb_agg(u order by n), '[]') from jsonb_array_elements(new.images) with ordinality x(u, n) where not coalesce(kept, '[]') @> jsonb_build_array(u));
  insert into public.hidden_photos (medicine_id, images) values (new.id, kept) on conflict (medicine_id) do update set images = excluded.images;
  new.images := (select coalesce(jsonb_agg(u order by n), '[]') from jsonb_array_elements(new.images) with ordinality x(u, n) where not public._other_site(u #>> '{}'));
  return new;
end $$;
create trigger hide_site_photos before insert or update of images on public.medicines for each row execute function public._hide_site_photos();
revoke all on function public._site_photos(), public._other_site(text), public._hide_site_photos() from public, anon, authenticated;

create function public.site_photos(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return jsonb_build_object('on', public._site_photos(), 'others', (select count(*) from public.medicines m left join public.hidden_photos h on h.medicine_id = m.id
    where exists (select 1 from jsonb_array_elements_text(m.images || coalesce(h.images, '[]')) u where public._other_site(u))));
end $$;

create function public.set_site_photos(p_token text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  insert into public.settings (key, value, updated_at) values ('site_photos', to_jsonb(coalesce(p_on, false)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  if p_on then
    -- the old list in its order, without our own photos that the admin removed meanwhile, then what he added
    update public.medicines m set images = (
      select coalesce(jsonb_agg(z.u order by z.part, z.n), '[]') from (
        select 1 part, n, u from jsonb_array_elements(h.images) with ordinality a(u, n) where public._other_site(u #>> '{}') or m.images @> jsonb_build_array(u)
        union all select 2, n, u from jsonb_array_elements(m.images) with ordinality b(u, n) where not h.images @> jsonb_build_array(u)) z)
      from public.hidden_photos h where h.medicine_id = m.id;
    delete from public.hidden_photos;
  else
    update public.medicines set images = images where images::text ~* '"\s*(https?:)?//';   -- the trigger does the work
  end if;
  return public.site_photos(p_token);
end $$;
revoke all on function public.site_photos(text), public.set_site_photos(text, boolean) from public, anon, authenticated;
grant execute on function public.site_photos(text), public.set_site_photos(text, boolean) to anon, authenticated;
