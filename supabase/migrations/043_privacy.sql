-- 3.3: the patient agrees before a prescription goes to the AI, personal data is forgotten after its time, and a user can delete the account.
alter table public.users add column ai_consent_at timestamptz, add column deleted_at timestamptz;
alter table public.users alter column phone drop not null;                       -- a deleted account has no phone, so the number is free again

create function public.my_account(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  return jsonb_build_object('name', u.full_name, 'phone', u.phone, 'email', u.email, 'role', u.role, 'created_at', u.created_at,
    'ai_consent', u.ai_consent_at is not null, 'demo', public._is_demo(u.phone));
end $$;

create function public.set_ai_consent(p_token text, p_agree boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin
  update public.users set ai_consent_at = case when p_agree then coalesce(ai_consent_at, now()) end where id = uid;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.rx_read_start(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient'); n int;
begin
  if not exists (select 1 from public.users where id = uid and ai_consent_at is not null) then
    raise exception 'Please agree first that Google Gemini reads the photo.';
  end if;
  select count(*) into n from public.prescription_reads where patient_id = uid and at > now() - interval '1 day';
  if n >= 20 then raise exception 'You can read up to 20 prescriptions a day. Add the medicines by hand instead.'; end if;
  insert into public.prescription_reads (patient_id) values (uid);
  return (select jsonb_agg(jsonb_build_object('id', id, 'n', trade_name || ' ' || strength || ' ' || form,
            'i', active_ingredient, 'ar', name_ar) order by trade_name) from public.medicines);
end $$;


-- The orders of a deleted patient stay in the pharmacy without a name, and the orders of a deleted pharmacy stay with its patients.
create function public.delete_account(p_token text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token); ph uuid; lic uuid;
begin
  if u.role = 'admin' then raise exception 'The admin account can not be deleted here.'; end if;
  if public._is_demo(u.phone) then raise exception 'A shared demo account can not be deleted.'; end if;
  if u.pass_hash <> crypt(coalesce(p_password, ''), u.pass_hash) then raise exception 'Your password is not right.'; end if;
  perform 1 from public.users where id = u.id for update;                      -- a new order of this patient waits, then fails
  select id, license_id into ph, lic from public.pharmacies where owner_id = u.id for update;
  if exists (select 1 from public.reservations where (patient_id = u.id or pharmacy_id = ph) and status in ('waiting', 'accepted', 'on_the_way')) then
    raise exception 'You still have an open order. Finish it or cancel it first.';
  end if;

  update public.pharmacies set status = 'hidden', license_id = null where id = ph;
  delete from public.stock where pharmacy_id = ph;
  update public.reservations set delivery_address = null, photo_id = null where patient_id = u.id;
  update public.photos set created_at = 'epoch' where owner_id = u.id;         -- the next clean-up deletes the files
  update public.searches set patient_id = null, lat = null, lng = null where patient_id = u.id;
  update public.medicine_lookups set patient_id = null where patient_id = u.id;
  update public.wrong_stock_reports set note = null where patient_id = u.id;
  delete from public.alerts where patient_id = u.id;
  delete from public.notifications where user_id = u.id;
  delete from public.prescription_reads where patient_id = u.id;
  delete from public.sms_codes where phone = u.phone or email = u.email;
  delete from public.sms_outbox where phone = u.phone;
  delete from public.sessions where user_id = u.id;
  update public.users set full_name = 'Deleted account', phone = null, email = null, area = null, pass_hash = '', phone_verified = false, email_verified = false,
         loc_where = null, loc_lat = null, loc_lng = null, loc_label = null, ai_consent_at = null, deleted_at = now() where id = u.id;
  return jsonb_build_object('ok', true);
end $$;

-- What the privacy page promises. expire_old runs every 5 minutes, this part works once an hour.
create function public._forget_old() returns void language plpgsql security definer set search_path = public as $$
declare mine int;
begin
  insert into public.settings (key) values ('forget')
  on conflict (key) do update set updated_at = now() where settings.updated_at < now() - interval '1 hour';
  get diagnostics mine = row_count;
  if mine = 0 then return; end if;
  update public.reservations set delivery_address = null where delivery_address is not null and closed_at < now() - interval '30 days';
  update public.searches set patient_id = null, lat = null, lng = null
   where created_at < now() - interval '90 days' and (patient_id is not null or lat is not null);
  update public.medicine_lookups set patient_id = null where at < now() - interval '90 days' and patient_id is not null;
  delete from public.notifications where created_at < now() - interval '90 days';
  delete from public.alerts where not active and coalesce(sent_at, expires_at) < now() - interval '90 days';
  delete from public.sms_codes where created_at < now() - interval '7 days';
  delete from public.sms_outbox where created_at < now() - interval '7 days';
  delete from public.prescription_reads where at < now() - interval '7 days';
  delete from public.sessions where expires_at < now();
end $$;

create or replace function public.expire_old()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; r record; h int; mname text; pname text; owner uuid;
begin
  for r in update public.reservations set status = 'expired', closed_at = now()
            where id in (select id from public.reservations
                          where (status = 'accepted' and fulfil = 'pickup' and pickup_by < now())
                             or (status = 'accepted' and fulfil = 'delivery' and accepted_at < now() - interval '24 hours')
                             or (status = 'accepted' and fulfil = 'shipping' and accepted_at < now() - interval '48 hours')
                             or (status = 'waiting' and created_at < now() - interval '24 hours') for update skip locked)
           returning id, patient_id, pharmacy_id, medicine_id, fulfil, accepted_at loop
    perform public._give_back(r.id);
    if r.fulfil = 'pickup' and r.accepted_at is not null then
      perform public._notify(r.patient_id, 'Reservation expired', 'You did not pick up your reservation in time.');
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
  perform public._forget_old();
  return n;
end $$;


revoke all on function public.my_account(text), public.set_ai_consent(text, boolean), public.delete_account(text, text), public._forget_old() from public, anon, authenticated;
grant execute on function public.my_account(text), public.set_ai_consent(text, boolean), public.delete_account(text, text) to anon, authenticated;
