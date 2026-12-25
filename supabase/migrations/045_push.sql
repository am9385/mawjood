-- 4.1: notifications on the phone (web push, free). One row = one browser that said yes.
-- After a new message the database calls the edge function "push", which takes the waiting messages with push_due and sends them.
create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  lang       text not null default 'ar' check (lang in ('ar', 'en')),
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
alter table public.notifications add column pushed_at timestamptz;
create index on public.notifications (created_at) where pushed_at is null;

-- only the push servers of the browsers, so nobody can make our server call another address
create function public.push_subscribe(p_token text, p_endpoint text, p_p256dh text, p_auth text, p_lang text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  if coalesce(p_endpoint, '') !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/' or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'This browser can not get notifications.';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, lang) values (u.id, p_endpoint, p_p256dh, p_auth, case when p_lang = 'en' then 'en' else 'ar' end)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang;
  delete from public.push_subscriptions where user_id = u.id and id not in (select id from public.push_subscriptions where user_id = u.id order by id desc limit 5);
  return jsonb_build_object('ok', true);
end $$;

create function public.push_unsubscribe(p_token text, p_endpoint text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = u.id;
  return jsonb_build_object('ok', true);
end $$;

-- the messages of the last hour that were not sent to a phone; taking them marks them, so each one goes out once
create function public.push_due()
returns jsonb language sql security definer set search_path = public as $$
  with n as (update public.notifications set pushed_at = now()
              where id in (select id from public.notifications x where pushed_at is null and created_at > now() - interval '1 hour'
                              and exists (select 1 from public.push_subscriptions s where s.user_id = x.user_id)
                            order by id limit 100 for update skip locked)
             returning user_id, title)
  select coalesce(jsonb_agg(jsonb_build_object('title', n.title, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'lang', s.lang)), '[]')
    from n join public.push_subscriptions s on s.user_id = n.user_id
$$;
create function public.push_gone(p_endpoints text[]) returns void
language sql security definer set search_path = public as $$ delete from public.push_subscriptions where endpoint = any (p_endpoints) $$;

create or replace function public.delete_account(p_token text, p_password text)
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
  delete from public.push_subscriptions where user_id = u.id;
  delete from public.sessions where user_id = u.id;
  update public.users set full_name = 'Deleted account', phone = null, email = null, area = null, pass_hash = '', phone_verified = false, email_verified = false,
         loc_where = null, loc_lat = null, loc_lng = null, loc_label = null, ai_consent_at = null, deleted_at = now() where id = u.id;
  return jsonb_build_object('ok', true);
end $$;


revoke all on function public.push_subscribe(text, text, text, text, text), public.push_unsubscribe(text, text), public.push_due(), public.push_gone(text[]) from public, anon, authenticated;
grant execute on function public.push_subscribe(text, text, text, text, text), public.push_unsubscribe(text, text) to anon, authenticated;
grant execute on function public.push_due(), public.push_gone(text[]) to service_role;

-- only on Supabase (042 turned pg_net on): the call goes out after the transaction is saved. A problem here never stops an order.
do $$
begin
  if to_regnamespace('net') is not null then
    execute $q$
      create function public._push_now() returns trigger language plpgsql security definer set search_path = public as $f$
      begin
        if exists (select 1 from new_rows n join public.push_subscriptions s on s.user_id = n.user_id) then
          perform net.http_post(url := 'https://kbwukivhvnqwiosixrzg.supabase.co/functions/v1/push', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{"action": "send"}'::jsonb);
        end if;
        return null;
      exception when others then return null;
      end $f$;
      revoke all on function public._push_now() from public, anon, authenticated;
      create trigger push_now after insert on public.notifications referencing new table as new_rows for each statement execute function public._push_now();
    $q$;
  end if;
end $$;
