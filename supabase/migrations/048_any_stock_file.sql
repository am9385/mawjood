-- 4.7: the pharmacist can upload the file of the pharmacy's own program. The page matches the names (web/js/stockfile.js),
-- so it needs the Arabic name and the pack, and it sends the number of the medicine. The name and strength must still agree with it.
create or replace function public.upload_stock(p_token text, p_columns text[], p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid; col text; r jsonb; mid bigint; st text; label text; q text; l text;
        updated int := 0; unmatched jsonb := '[]'; bad jsonb := '[]';
begin                                                                          -- 14.1 - 14.3
  select id into ph from public.pharmacies where owner_id = uid and status = 'approved';
  if ph is null then raise exception 'Your pharmacy is not approved yet.'; end if;
  foreach col in array array['trade_name', 'strength', 'status', 'quantity'] loop
    if not col = any (p_columns) then raise exception 'The file is missing the column "%".', col; end if;
  end loop;
  for r in select * from jsonb_array_elements(p_rows) loop
    st := lower(trim(r->>'status')); q := coalesce(trim(r->>'quantity'), ''); l := coalesce(trim(r->>'strips'), '');
    if st = 'out of stock' then st := 'out'; end if;
    label := coalesce(r->>'trade_name', '?') || ' ' || coalesce(r->>'strength', '');
    select id into mid from public.medicines
     where (not r ? 'medicine_id' or id::text = r->>'medicine_id') and lower(trade_name) = lower(trim(r->>'trade_name')) and lower(strength) = lower(trim(r->>'strength')) limit 1;
    if mid is null then unmatched := unmatched || to_jsonb(label); continue; end if;
    if st is null or st not in ('available', 'low', 'out') or q !~ '^[0-9]{0,6}$' or l !~ '^[0-9]{0,4}$'
       or (st <> 'out' and coalesce(nullif(q, '')::int, 0) = 0 and coalesce(nullif(l, '')::int, 0) = 0) then
      bad := bad || to_jsonb(label); continue;
    end if;
    begin
      perform public.set_stock(p_token, mid, st, nullif(q, '')::int, nullif(l, '')::int);
      updated := updated + 1;
    exception when raise_exception then bad := bad || to_jsonb(label);           -- strips only, of a medicine that has no strips
    end;
  end loop;
  return jsonb_build_object('updated', updated, 'not_matched', jsonb_array_length(unmatched), 'not_matched_rows', unmatched, 'bad_rows', bad);  -- 14.2
end $$;

create or replace function public.stock_list(p_token text, p_query text DEFAULT ''::text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin                                                                          -- 13.3, 15.2, 15.3
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('medicine_id', m.id, 'trade_name', m.trade_name, 'strength', m.strength,
            'form', m.form, 'name_ar', m.name_ar, 'price_pack', m.price_pack, 'status', coalesce(s.status, 'out'), 'quantity', coalesce(s.quantity, 0), 'strips', coalesce(s.strips, 0),
            'strips_per_pack', m.strips_per_pack, 'held_packs', coalesce(h.packs, 0), 'held_strips', coalesce(h.strips, 0), 'updated_at', s.updated_at,
            'outdated', s.updated_at is null or s.updated_at < now() - interval '48 hours') order by m.trade_name)
    from public.medicines m left join public.stock s on s.medicine_id = m.id and s.pharmacy_id = ph
    left join (select medicine_id, sum(packs) filter (where unit <> 'strip') packs, sum(packs) filter (where unit = 'strip') strips
                 from public.reservations where pharmacy_id = ph and held and status in ('accepted', 'on_the_way') group by 1) h on h.medicine_id = m.id
   where p_query = '' or m.trade_name ilike '%' || p_query || '%' or m.active_ingredient ilike '%' || p_query || '%'), '[]');
end $$;
