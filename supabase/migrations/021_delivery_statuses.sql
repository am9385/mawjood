-- 021: two new order statuses for delivery: on_the_way and delivered
alter table public.reservations drop constraint if exists reservations_status_check;
alter table public.reservations add constraint reservations_status_check
  check (status in ('waiting', 'accepted', 'on_the_way', 'delivered', 'rejected', 'picked_up', 'expired', 'cancelled'));
