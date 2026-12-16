-- 010, demo only: the sample pharmacies have no real pharmacist, so they answer a reservation by themselves about
-- a minute after it is sent: accept when the medicine is still in stock, reject when it is not. It does the same thing
-- that decide() does (AcceptDecision / RejectDecision). El Shifa Pharmacy (01000000002) is not included, so the
-- pharmacist side can still be shown by hand. Real pharmacies (non-demo phones) are never touched.
create or replace function public._demo_autoreply() returns int
language plpgsql security definer set search_path = public, extensions as $$
declare r record; code text; n int := 0;
begin
  for r in select rv.id, rv.patient_id, rv.pharmacy_id, rv.medicine_id, p.name pname, m.trade_name mname, s.status sstatus
             from public.reservations rv
             join public.pharmacies p on p.id = rv.pharmacy_id
             join public.users u on u.id = p.owner_id
             join public.medicines m on m.id = rv.medicine_id
             left join public.stock s on s.pharmacy_id = rv.pharmacy_id and s.medicine_id = rv.medicine_id
            where rv.status = 'waiting' and rv.created_at < now() - interval '40 seconds'
              and public._is_demo(u.phone) and u.phone <> '01000000002'
            for update of rv skip locked loop
    if r.sstatus in ('available', 'low') then
      code := lpad((floor(random() * 10000))::int::text, 4, '0');
      update public.reservations set status = 'accepted', pickup_code = code, accepted_at = now() where id = r.id;
      perform public._notify(r.patient_id, 'Reservation accepted',
        r.pname || ' accepted your reservation of ' || r.mname || '. Pickup code: ' || code || '. Please pick it up within 2 hours.');
    else
      update public.reservations set status = 'rejected', reject_reason = 'The last pack was just sold.', closed_at = now() where id = r.id;
      perform public._notify(r.patient_id, 'Reservation rejected',
        r.pname || ' rejected your reservation of ' || r.mname || '. Reason: The last pack was just sold.');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public._demo_autoreply() from public, anon, authenticated;
select cron.schedule('demo-autoreply', '* * * * *', 'select public._demo_autoreply()');
