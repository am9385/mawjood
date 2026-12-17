-- 6.5: when the AI service was only busy ("web search failed"), the name is not remembered as "not found",
-- so the next patient (or the same one a minute later) can try again. ok stays null for these lookups.
create or replace function public.learn_finish(p_lookup bigint, p_medicine bigint, p_note text)
returns void language sql security definer set search_path = public as $$
  update public.medicine_lookups
     set medicine_id = p_medicine,
         ok = case when p_medicine is not null then true when p_note = 'web search failed' then null else false end,
         note = left(p_note, 300)
   where id = p_lookup;
$$;
revoke all on function public.learn_finish(bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.learn_finish(bigint, bigint, text) to service_role;
update public.medicine_lookups set ok = null where ok = false and note = 'web search failed';
