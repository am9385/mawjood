-- 2.4: a delivery that is not sent out in 24 hours (shipping: 48) ends by itself and the stock comes back.
-- An order that already left the pharmacy is never closed alone: the admin sees it when it is late.
-- 2.8: a patient saves a place anywhere in Egypt, not only in Alexandria.
create or replace function public.expire_old() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; r record; h int; mname text; pname text; owner uuid;
begin
  for r in update public.reservations set status = 'expired', closed_at = now()
            where id in (select id from public.reservations
                          where (status = 'accepted' and fulfil = 'pickup' and accepted_at < now() - interval '2 hours')
                             or (status = 'accepted' and fulfil = 'delivery' and accepted_at < now() - interval '24 hours')
                             or (status = 'accepted' and fulfil = 'shipping' and accepted_at < now() - interval '48 hours')
                             or (status = 'waiting' and created_at < now() - interval '24 hours') for update skip locked)
           returning id, patient_id, pharmacy_id, medicine_id, fulfil, accepted_at loop
    perform public._give_back(r.id);
    if r.fulfil = 'pickup' and r.accepted_at is not null then
      perform public._notify(r.patient_id, 'Reservation expired', 'You did not pick up your reservation within 2 hours.');
    else
      h := case when r.fulfil = 'shipping' then 48 else 24 end;
      select trade_name into mname from public.medicines where id = r.medicine_id;
      select p.name, p.owner_id into pname, owner from public.pharmacies p where p.id = r.pharmacy_id;
      perform public._notify(r.patient_id, 'Order ended', 'Your order of ' || mname || ' ended, because ' || pname || ' did not send it in ' || h
        || ' hours. You paid nothing. Please order from another pharmacy.');
      perform public._notify(owner, 'Order ended', 'The order of ' || mname || ' ended, because it was not sent in ' || h || ' hours. The amount is back in your stock.');
    end if;
    n := n + 1;
  end loop;
  update public.alerts set active = false where active and expires_at < now();
  return n;
end $$;

-- days after which an order that left the pharmacy is late
create function public._late_days(p_fulfil text, p_ship_days int) returns int
language sql immutable set search_path = public as $$ select case when p_fulfil = 'shipping' then coalesce(p_ship_days, 3) + 5 else 3 end $$;

create function public.late_orders(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength, 'packs', r.packs, 'unit', r.unit, 'fulfil', r.fulfil,
            'pharmacy', p.name, 'pharmacy_phone', p.phone, 'patient', u.full_name, 'patient_phone', u.phone, 'out_at', x.sent,
            'days', floor(extract(epoch from now() - x.sent) / 86400)::int) order by x.sent)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.pharmacies p on p.id = r.pharmacy_id
    join public.users u on u.id = r.patient_id cross join lateral (select coalesce(r.out_at, r.accepted_at) sent) x
   where r.status = 'on_the_way' and x.sent < now() - make_interval(days => public._late_days(r.fulfil, r.ship_days))), '[]');
end $$;

create or replace function public.pending_requests(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'pharmacist'); ph uuid;
begin
  perform public.expire_old();
  select id into ph from public.pharmacies where owner_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'medicine', m.trade_name || ' ' || m.strength,
            'rx_only', m.rx_only, 'packs', r.packs, 'unit', r.unit, 'status', r.status, 'patient', u.full_name, 'patient_phone', u.phone,
            'fulfil', r.fulfil, 'delivery_address', r.delivery_address, 'delivery_fee', r.delivery_fee, 'total', r.items_total + coalesce(r.delivery_fee, 0), 'patient_city', r.ship_to,
            'ship_days', r.ship_days, 'photo', ph2.image,
            'hours_left', case when r.status = 'accepted' and r.fulfil <> 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + case when r.fulfil = 'shipping' then interval '48 hours' else interval '24 hours' end - now()) / 3600)) end,
            'late', r.status = 'on_the_way' and coalesce(r.out_at, r.accepted_at) < now() - make_interval(days => public._late_days(r.fulfil, r.ship_days)), 'created_at', r.created_at, 'images', m.images,
            'minutes_left', case when r.status = 'accepted' and r.fulfil = 'pickup'
                 then greatest(0, ceil(extract(epoch from r.accepted_at + interval '2 hours' - now()) / 60)) end)
            order by r.created_at)
    from public.reservations r join public.medicines m on m.id = r.medicine_id join public.users u on u.id = r.patient_id
    left join public.prescription_photos ph2 on ph2.id = r.photo_id
   where r.pharmacy_id = ph and r.status in ('waiting', 'accepted', 'on_the_way')), '[]');
end $$;

create or replace function public.save_location(p_token text, p_where text, p_lat double precision, p_lng double precision, p_label text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  if p_lat is null or p_lng is null or p_lat not between 21.9 and 31.8 or p_lng not between 24.6 and 37.0 then
    raise exception 'This place is outside Egypt.';
  end if;
  update public.users set loc_where = left(p_where, 40), loc_lat = p_lat, loc_lng = p_lng, loc_label = left(p_label, 160) where id = u.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public._late_days(text, int), public.late_orders(text) from public, anon, authenticated;
grant execute on function public.late_orders(text) to anon, authenticated;
