-- 4B.2: the rehearsal of the live update (dev/tests/update.test.mjs) showed that the orders that were open before 038 do not hold their amount:
-- the packs that wait for them could be sold a second time. Here they hold it, the oldest order first, the same way place_order does.
-- An order that needs more than the stock has holds nothing: nobody knows what is really on that shelf, and the order still works.
do $$
declare r record; s public.stock; n int;
begin
  for r in select v.id, v.pharmacy_id, v.medicine_id, v.packs, v.unit, m.strips_per_pack spp
             from public.reservations v join public.medicines m on m.id = v.medicine_id
            where v.status in ('accepted', 'on_the_way') and not v.held order by v.created_at, v.id loop
    select * into s from public.stock where pharmacy_id = r.pharmacy_id and medicine_id = r.medicine_id for update;
    if not found or s.status = 'out' then continue; end if;
    n := 0;
    if r.unit = 'strip' then
      if r.spp is null or r.packs > s.quantity * r.spp + s.strips then continue; end if;
      n := ceil(greatest(0, r.packs - s.strips)::numeric / r.spp);
      s.quantity := s.quantity - n; s.strips := s.strips + n * r.spp - r.packs;
    else
      if r.packs > s.quantity then continue; end if;
      s.quantity := s.quantity - r.packs;
    end if;
    update public.stock set quantity = s.quantity, strips = s.strips,             -- updated_at stays: only the pharmacist confirms the stock
           status = case when s.quantity = 0 and s.strips = 0 then 'out' else status end,
           before_out = case when s.quantity = 0 and s.strips = 0 then status end
     where pharmacy_id = r.pharmacy_id and medicine_id = r.medicine_id;
    update public.reservations set held = true, opened = n where id = r.id;
  end loop;
end $$;
