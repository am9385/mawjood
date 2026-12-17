-- 030: lookup_hint also finds the active ingredient saved under the same first word ("Sinomarin" and "Sinomarin Spray")
create or replace function public.lookup_hint(p_token text, p_query text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); ing text; words text[]; w1 text := lower(split_part(trim(p_query), ' ', 1));
begin
  select substring(note from 'ingredient: (.+)$') into ing from public.medicine_lookups
   where note like '%ingredient: %'
     and (lower(query) = lower(trim(p_query)) or (length(w1) >= 4 and lower(split_part(query, ' ', 1)) = w1))
   order by (lower(query) = lower(trim(p_query))) desc, at desc limit 1;
  if ing is null then return jsonb_build_object('active_ingredient', null, 'same', '[]'::jsonb); end if;
  words := array[lower(trim(split_part(ing, '+', 1)))];
  if lower(ing) ~ 'sea ?water|sodium chloride|saline' then words := words || array['sodium chloride', 'sea water', 'seawater', 'saline']; end if;
  if lower(ing) ~ 'acetaminophen|paracetamol' then words := words || array['paracetamol', 'acetaminophen']; end if;
  if lower(ing) ~ 'salbutamol|albuterol' then words := words || array['salbutamol', 'albuterol']; end if;
  return jsonb_build_object('active_ingredient', ing, 'same', (select coalesce(jsonb_agg(m.id order by m.trade_name), '[]') from (
      select id, trade_name from public.medicines m
       where on_market and exists (select 1 from unnest(words) w where length(w) >= 4 and lower(m.active_ingredient) like '%' || w || '%')
       order by trade_name limit 4) m));
end $$;
