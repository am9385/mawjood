-- 4.3: one switch for everything that is not real: the sample pharmacies (phones 010000000xx), the shared logins,
-- the robots that answer orders and refresh the stock, and the demo inbox. It is on after this migration, so nothing changes
-- until the admin turns it off on the page "System". Turning it off deletes nothing.
insert into public.settings (key, value) values ('demo', 'true') on conflict (key) do nothing;
create function public._demo() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'true'::jsonb from public.settings where key = 'demo'), false)
$$;
revoke all on function public._demo() from public, anon, authenticated;

-- hidden by the switch, not by the admin
alter table public.pharmacies add column demo_off boolean not null default false;

create function public._sample_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and not public._demo() and exists (select 1 from public.users u where u.id = new.owner_id and public._is_demo(u.phone)) then
    raise exception 'This is a sample pharmacy. Turn the demo on first.';
  end if;
  return new;
end $$;
revoke all on function public._sample_guard() from public, anon, authenticated;
create trigger sample_guard before insert or update of status on public.pharmacies for each row execute function public._sample_guard();

create function public.set_demo(p_token text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r record;
begin
  perform public._need(p_token, 'admin');
  insert into public.settings (key, value, updated_at) values ('demo', to_jsonb(coalesce(p_on, false)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  if p_on then
    update public.pharmacies set status = 'approved', demo_off = false where demo_off and status = 'hidden';
    return jsonb_build_object('on', true);
  end if;
  -- orders between a real person and the demo can not go on
  for r in update public.reservations rv set status = 'cancelled', closed_at = now()
             from public.pharmacies p, public.users o, public.users c
            where p.id = rv.pharmacy_id and o.id = p.owner_id and c.id = rv.patient_id and rv.status in ('waiting', 'accepted', 'on_the_way')
              and (public._is_demo(o.phone) or public._is_demo(c.phone))
           returning rv.id, rv.patient_id, p.owner_id, p.name pname, (select trade_name from public.medicines where id = rv.medicine_id) mname,
                     public._is_demo(o.phone) sample, public._is_demo(c.phone) shared loop
    perform public._give_back(r.id);
    if not r.shared then
      perform public._notify(r.patient_id, 'Order ended', 'Your order of ' || r.mname || ' ended, because ' || r.pname || ' was a sample pharmacy. You paid nothing. Please order from another pharmacy.');
    elsif not r.sample then
      perform public._notify(r.owner_id, 'Order ended', 'The order of ' || r.mname || ' ended, because it came from a demo account. The amount is back in your stock.');
    end if;
  end loop;
  update public.pharmacies p set status = 'hidden', demo_off = true from public.users u where u.id = p.owner_id and public._is_demo(u.phone) and p.status = 'approved';
  update public.alerts a set active = false from public.users u where u.id = a.patient_id and public._is_demo(u.phone) and a.active;
  delete from public.sessions s using public.users u where u.id = s.user_id and public._is_demo(u.phone) and u.role <> 'admin';
  return jsonb_build_object('on', false);
end $$;

create function public.site_info() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('demo', public._demo())
$$;
create function public.system_info(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return jsonb_build_object('demo', (select jsonb_build_object('on', public._demo(),
      'pharmacies', count(*) filter (where public._is_demo(u.phone) and (p.status = 'approved' or p.demo_off)),
      'real', count(*) filter (where not public._is_demo(u.phone) and p.status = 'approved'))
    from public.pharmacies p join public.users u on u.id = p.owner_id));
end $$;

create or replace function public.login(p_phone text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin                                                                          -- 2.1
  select * into u from public.users where phone = p_phone;
  if not found then raise exception 'Wrong phone number or password.'; end if;
  if u.locked_until is not null and u.locked_until > now() then                 -- 2.4
    raise exception 'This account is locked for % more minutes after 5 wrong attempts.',
      ceil(extract(epoch from u.locked_until - now()) / 60);
  end if;
  if u.pass_hash <> crypt(p_password, u.pass_hash) then
    if u.failed_logins + 1 >= 5 then
      update public.users set failed_logins = 0, locked_until = now() + interval '15 minutes' where id = u.id;
      return jsonb_build_object('error', 'Wrong password 5 times. The account is locked for 15 minutes.');
    end if;
    update public.users set failed_logins = failed_logins + 1 where id = u.id;
    return jsonb_build_object('error', 'Wrong phone number or password.');
  end if;
  if u.role <> 'admin' and public._is_demo(u.phone) and not public._demo() then
    return jsonb_build_object('error', 'The demo is off. Create your own account.');
  end if;
  if not u.phone_verified and not u.email_verified then
    return jsonb_build_object('error', 'Please write the code we sent to your email first.', 'verify', true);
  end if;
  update public.users set failed_logins = 0, locked_until = null where id = u.id;
  return jsonb_build_object('token', public._new_session(u.id), 'role', u.role, 'name', u.full_name, 'needs_email', public._needs_email(u));
end $$;

create or replace function public._demo_autoreply()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare r record; code text; n int := 0;
begin
  if not public._demo() then return 0; end if;
  for r in select rv.id, rv.patient_id, p.name pname, m.trade_name mname, p.id pharmacy
             from public.reservations rv
             join public.pharmacies p on p.id = rv.pharmacy_id join public.users u on u.id = p.owner_id
             join public.medicines m on m.id = rv.medicine_id
            where rv.status = 'waiting' and rv.created_at < now() - interval '40 seconds'
              and public._is_demo(u.phone) and u.phone <> '01000000002'
            for update of rv skip locked loop
    code := public._order_code(r.pharmacy);
    update public.reservations set status = 'accepted', pickup_code = code, accepted_at = now() where id = r.id;
    perform public._notify(r.patient_id, 'Reservation accepted',
      r.pname || ' accepted your reservation of ' || r.mname || '. Pickup code: ' || code || '. ' || public._pickup_text(r.id));
    n := n + 1;
  end loop;
  for r in update public.reservations rv set status = 'on_the_way', out_at = now()
             from public.pharmacies p, public.users u
            where p.id = rv.pharmacy_id and u.id = p.owner_id and public._is_demo(u.phone) and u.phone <> '01000000002'
              and rv.status = 'accepted' and rv.fulfil in ('delivery', 'shipping') and rv.accepted_at < now() - interval '1 minute'
           returning rv.patient_id, rv.fulfil, rv.ship_days, p.name pname, (select trade_name from public.medicines where id = rv.medicine_id) mname loop
    perform public._notify(r.patient_id, case when r.fulfil = 'shipping' then 'Shipped' else 'On the way' end,
      case when r.fulfil = 'shipping' then 'Your order of ' || r.mname || ' was shipped from ' || r.pname || '. It arrives in '
           || coalesce(r.ship_days, 1) || case when coalesce(r.ship_days, 1) = 1 then ' day.' else ' days.' end
      else 'Your order of ' || r.mname || ' left ' || r.pname || ' and is on the way to you.' end);
    n := n + 1;
  end loop;
  for r in update public.reservations rv set status = 'delivered', closed_at = now()
             from public.pharmacies p, public.users u
            where p.id = rv.pharmacy_id and u.id = p.owner_id and public._is_demo(u.phone) and u.phone <> '01000000002'
              and rv.status = 'on_the_way' and rv.fulfil = 'delivery' and rv.out_at < now() - interval '4 minutes'
           returning rv.patient_id loop
    perform public._notify(r.patient_id, 'Delivered', 'Thank you. Your order was delivered.');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public._demo_refresh_stock()
returns void language sql security definer set search_path = public as $$
  update public.stock s
     set updated_at = now() - make_interval(hours => (case when p.name = 'Smouha Pharmacy' and s.medicine_id % 4 = 0 then 60
                                                          else 3 + (abs(hashtext(p.name)) % 7 * 11 + s.medicine_id * 5) % 37 end)::int)
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.id = s.pharmacy_id and public._is_demo(u.phone) and public._demo() and s.updated_at < now() - interval '40 hours';
  update public.stock s set status = s.before_out, before_out = null, quantity = 10, strips = 0
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.id = s.pharmacy_id and public._is_demo(u.phone) and public._demo() and s.status = 'out' and s.before_out is not null;
$$;

create or replace function public._sms(p_phone text, p_body text)
returns void language sql security definer set search_path = public as $$
  insert into public.sms_outbox (phone, body) select p_phone, p_body where public._is_demo(p_phone) and public._demo();
$$;

create or replace function public.demo_sms_inbox(p_phone text)
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('body', body, 'at', created_at) order by created_at desc), '[]')
    from (select * from public.sms_outbox where phone = p_phone and public._is_demo(p_phone) and public._demo() order by created_at desc limit 5) x;
$$;

revoke all on function public.set_demo(text, boolean), public.site_info(), public.system_info(text) from public, anon, authenticated;
grant execute on function public.set_demo(text, boolean), public.site_info(), public.system_info(text) to anon, authenticated;
