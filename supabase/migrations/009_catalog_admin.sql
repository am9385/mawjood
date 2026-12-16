-- 009: the admin also sets the category and the Arabic name when adding or editing a medicine (18.1, 18.2)
drop function if exists public.save_medicine(text, bigint, text, text, text, text, boolean);
create or replace function public.save_medicine(p_token text, p_id bigint, p_trade text, p_active text, p_strength text, p_form text, p_rx boolean,
                                                p_category text default null, p_name_ar text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare nid bigint;
begin
  perform public._need(p_token, 'admin');
  if coalesce(trim(p_trade), '') = '' or coalesce(trim(p_active), '') = '' or coalesce(trim(p_strength), '') = '' then
    raise exception 'Trade name, active ingredient and strength are required.';
  end if;
  if p_id is null then
    insert into public.medicines (trade_name, active_ingredient, strength, form, rx_only, category, name_ar)
    values (trim(p_trade), trim(p_active), trim(p_strength), coalesce(p_form, 'Tablets'), coalesce(p_rx, false),
            nullif(trim(p_category), ''), nullif(trim(p_name_ar), '')) returning id into nid;
  else
    update public.medicines set trade_name = trim(p_trade), active_ingredient = trim(p_active), strength = trim(p_strength),
           form = p_form, rx_only = p_rx, category = nullif(trim(p_category), ''), name_ar = nullif(trim(p_name_ar), '')
     where id = p_id returning id into nid;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
exception when unique_violation then
  raise exception 'This medicine is already in the catalog.';
end $$;
revoke all on function public.save_medicine(text, bigint, text, text, text, text, boolean, text, text) from public;
grant execute on function public.save_medicine(text, bigint, text, text, text, text, boolean, text, text) to anon, authenticated;
