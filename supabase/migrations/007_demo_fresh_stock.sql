-- Demo only: the sample pharmacies do not have real pharmacists who update the stock, so without this every sample
-- pharmacy would show "Stock may be outdated" two days after the seed. Once a day this moves the sample stock times
-- back into the last 40 hours. A few items in Smouha Pharmacy stay 60 hours old on purpose, to show the outdated label (15.1).
-- Stock that a user changed in the app in the last 40 hours is not touched.
create or replace function public._demo_refresh_stock() returns void
language sql security definer set search_path = public as $$
  update public.stock s
     set updated_at = now() - make_interval(hours => (case when p.name = 'Smouha Pharmacy' and s.medicine_id % 4 = 0 then 60
                                                          else 3 + (abs(hashtext(p.name)) % 7 * 11 + s.medicine_id * 5) % 37 end)::int)
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.id = s.pharmacy_id and public._is_demo(u.phone) and s.updated_at < now() - interval '40 hours';
$$;
revoke all on function public._demo_refresh_stock() from public, anon, authenticated;
select public._demo_refresh_stock();
select cron.schedule('demo-refresh-stock', '17 3 * * *', 'select public._demo_refresh_stock()');
