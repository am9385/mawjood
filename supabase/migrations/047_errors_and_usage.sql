-- 4.5: a small log of things that broke, and the usage numbers for the admin page "System".
-- One row = one kind of error on one day, with a counter. No user, no phone, no text that a person wrote.
create table public.error_log (
  day     date not null default (now() at time zone 'Africa/Cairo')::date,
  place   text not null,
  message text not null,
  version text not null default '',
  n       int not null default 1,
  last_at timestamptz not null default now(),
  primary key (day, place, message)
);
alter table public.error_log enable row level security;
revoke all on public.error_log from public, anon, authenticated;

-- everybody may call this, so it is limited: short clean text, 200 kinds of error a day
create function public.report_error(p_place text, p_message text, p_version text)
returns void language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Africa/Cairo')::date; m text := left(coalesce(p_message, ''), 1000); pl text;
begin
  pl := left(regexp_replace(coalesce(p_place, ''), '[^A-Za-z0-9_/ .:-]', '', 'g'), 80);
  m := regexp_replace(m, ':\s*".*$', '');                                        -- the value after "invalid input ...:"
  m := regexp_replace(m, '\([^()]*\)=\([^()]*\)', '(...)', 'g');                  -- Key (phone)=(...)
  m := regexp_replace(m, '\S+@\S+', '(email)', 'g');
  m := regexp_replace(m, '[0-9a-fA-F-]{16,}', '#', 'g');                          -- tokens and ids
  m := regexp_replace(m, '[0-9٠-٩۰-۹]{4,}', '#', 'g');                            -- phones and codes
  m := left(trim(regexp_replace(m, '\s+', ' ', 'g')), 200);
  if pl = '' or m = '' then return; end if;
  update public.error_log set n = n + 1, last_at = now(), version = left(regexp_replace(coalesce(p_version, ''), '\D', '', 'g'), 6)
   where day = d and place = pl and message = m and n < 1000000;
  if found or (select count(*) from public.error_log where day = d) >= 200 then return; end if;
  insert into public.error_log (day, place, message, version) values (d, pl, m, left(regexp_replace(coalesce(p_version, ''), '\D', '', 'g'), 6)) on conflict do nothing;
end $$;

create or replace function public._forget_old()
returns void language plpgsql security definer set search_path = public as $$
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
  delete from public.error_log where day < current_date - 30;
  delete from public.sessions where expires_at < now();
end $$;

create or replace function public.system_info(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return jsonb_build_object(
    'usage', (select jsonb_agg(jsonb_build_object('days', x.d, 'searches', s.n, 'found', s.found, 'orders', o.n, 'done', o.done, 'patients', c.n) order by x.d)
      from (values (1), (7), (30)) x(d)
      cross join lateral (select count(*) n, count(*) filter (where q.found) found from public.searches q left join public.users u on u.id = q.patient_id
                           where q.created_at > now() - make_interval(days => x.d) and (u.id is null or not public._is_demo(u.phone))) s
      cross join lateral (select count(*) n, count(*) filter (where r.status in ('picked_up', 'delivered')) done
                            from public.reservations r join public.pharmacies p on p.id = r.pharmacy_id join public.users w on w.id = p.owner_id left join public.users u on u.id = r.patient_id
                           where r.created_at > now() - make_interval(days => x.d) and not public._is_demo(w.phone) and (u.id is null or not public._is_demo(u.phone))) o
      cross join lateral (select count(*) n from public.users u where u.role = 'patient' and u.created_at > now() - make_interval(days => x.d) and u.deleted_at is null
                             and not public._is_demo(u.phone)) c),
    'errors', (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from (select day, place, message, version, n, last_at from public.error_log order by last_at desc limit 50) e),
    'demo', (select jsonb_build_object('on', public._demo(),
      'pharmacies', count(*) filter (where public._is_demo(u.phone) and (p.status = 'approved' or p.demo_off)),
      'real', count(*) filter (where not public._is_demo(u.phone) and p.status = 'approved'))
    from public.pharmacies p join public.users u on u.id = p.owner_id));
end $$;

revoke all on function public.report_error(text, text, text) from public, anon, authenticated;
grant execute on function public.report_error(text, text, text) to anon, authenticated;
