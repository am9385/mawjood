-- 4B.5: what the load test (dev/load.mjs: 340 pharmacies, 780,000 stock rows, 400,000 searches) showed as slow.

-- 1. "When did this pharmacy last touch its stock" read all the rows of the pharmacy, for every pharmacy in the results of a search.
create index stock_last_touch on public.stock (pharmacy_id, updated_at desc);

-- 2. Every order made the list of all 10,000 codes to take one. Now it tries a few random ones; the full list is only for a pharmacy with thousands of open orders.
create or replace function public._order_code(p_pharmacy uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  perform pg_advisory_xact_lock(hashtext('order code ' || p_pharmacy));
  for i in 1..8 loop
    c := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 10000)::text, 4, '0');
    if not exists (select 1 from public.reservations r where r.pharmacy_id = p_pharmacy and r.status in ('accepted', 'on_the_way') and r.pickup_code = c) then return c; end if;
  end loop;
  select lpad(g::text, 4, '0') into c from generate_series(0, 9999) g
   where not exists (select 1 from public.reservations r where r.pharmacy_id = p_pharmacy and r.status in ('accepted', 'on_the_way')
                     and r.pickup_code = lpad(g::text, 4, '0'))
   order by gen_random_bytes(4) limit 1;
  if c is null then raise exception 'This pharmacy has too many open orders now. Try again later.'; end if;
  return c;
end $$;

-- 3. The hourly clean-up of old names runs inside the call of some user. With a long history that one user waited 19 seconds.
--    Now at most 5,000 rows of each kind at a time, the oldest first; the next hour takes the next ones.
create index searches_to_forget on public.searches (created_at) where patient_id is not null or lat is not null;
create index notifications_age on public.notifications (created_at);
create or replace function public._forget_old() returns void
language plpgsql security definer set search_path = public as $$
declare mine int;
begin
  insert into public.settings (key) values ('forget')
  on conflict (key) do update set updated_at = now() where settings.updated_at < now() - interval '1 hour';
  get diagnostics mine = row_count;
  if mine = 0 then return; end if;
  update public.reservations set delivery_address = null where delivery_address is not null and closed_at < now() - interval '30 days';
  update public.searches set patient_id = null, lat = null, lng = null
   where id in (select id from public.searches where created_at < now() - interval '90 days' and (patient_id is not null or lat is not null) order by created_at limit 5000);
  update public.medicine_lookups set patient_id = null where at < now() - interval '90 days' and patient_id is not null;
  delete from public.notifications where id in (select id from public.notifications where created_at < now() - interval '90 days' order by created_at limit 5000);
  delete from public.alerts where not active and coalesce(sent_at, expires_at) < now() - interval '90 days';
  delete from public.sms_codes where created_at < now() - interval '7 days';
  delete from public.sms_outbox where created_at < now() - interval '7 days';
  delete from public.prescription_reads where at < now() - interval '7 days';
  delete from public.error_log where day < current_date - 30;
  delete from public.sessions where expires_at < now();
end $$;
