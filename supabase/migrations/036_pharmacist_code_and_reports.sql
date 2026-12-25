-- 1.4: a pharmacist opens the account with the code from the email too; the admin sees the pharmacy only after that.
-- 1.5: one open wrong-stock report per patient, pharmacy and medicine and 10 a day.
drop function public.register_pharmacy(text, text, text, text, text, text, text, text, double precision, double precision, text);
create function public.register_pharmacy(p_owner_name text, p_phone text, p_password text, p_name text, p_address text, p_pharmacy_phone text,
  p_hours text, p_area text, p_lat double precision, p_lng double precision, p_license text, p_email text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; mail text := public._email(p_email);
begin                                                                          -- 4.1 - 4.3
  if coalesce(trim(p_owner_name), '') = '' then raise exception 'Write your name.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_address), '') = '' then raise exception 'Write the name of the pharmacy and its address.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  if coalesce(p_phone, '') !~ '^01[0-9]{9}$' then raise exception 'The phone number must be 11 digits and start with 01.'; end if;
  if p_lat is null or p_lng is null then raise exception 'Please pin the pharmacy location on the map.'; end if;
  if coalesce(p_license, '') !~ '^data:image/(jpeg|png|webp);base64,' or length(p_license) > 4000000 then
    raise exception 'Please upload a copy of the pharmacy license.';
  end if;
  perform public._free_phone(p_phone);
  insert into public.users (full_name, phone, area, role, pass_hash, email)
  values (trim(p_owner_name), p_phone, p_area, 'pharmacist', crypt(p_password, gen_salt('bf')), mail) returning id into uid;
  insert into public.pharmacies (owner_id, name, address, phone, working_hours, area, lat, lng, license_image)
  values (uid, trim(p_name), trim(p_address), p_pharmacy_phone, p_hours, p_area, p_lat, p_lng, p_license);
  return public._new_code(p_phone, 'verify', mail);
end $$;
revoke all on function public.register_pharmacy(text, text, text, text, text, text, text, text, double precision, double precision, text, text) from public, anon, authenticated;
grant execute on function public.register_pharmacy(text, text, text, text, text, text, text, text, double precision, double precision, text, text) to service_role;

create or replace function public.pending_pharmacies(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public._need(p_token, 'admin');
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'area', p.area,
            'phone', p.phone, 'hours', p.working_hours, 'owner', u.full_name, 'owner_phone', u.phone,
            'lat', p.lat, 'lng', p.lng, 'license', p.license_image, 'created_at', p.created_at) order by p.created_at)
    from public.pharmacies p join public.users u on u.id = p.owner_id
   where p.status = 'pending' and (u.phone_verified or u.email_verified)), '[]');
end $$;

-- keep the oldest open report of each group, close the copies, then the database itself refuses a second one
update public.wrong_stock_reports r set status = 'dismissed', reviewed_at = now()
 where status = 'open' and exists (select 1 from public.wrong_stock_reports o where o.status = 'open' and o.id < r.id
   and o.patient_id = r.patient_id and o.pharmacy_id = r.pharmacy_id and o.medicine_id is not distinct from r.medicine_id);
create unique index one_open_report on public.wrong_stock_reports (patient_id, pharmacy_id, medicine_id) where status = 'open';

create or replace function public.report_wrong_stock(p_token text, p_pharmacy uuid, p_medicine bigint, p_note text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public._need(p_token, 'patient');
begin                                                                          -- 19.1
  if (select count(*) from public.wrong_stock_reports where patient_id = uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'You can send up to 10 reports a day.';
  end if;
  insert into public.wrong_stock_reports (patient_id, pharmacy_id, medicine_id, note) values (uid, p_pharmacy, p_medicine, left(p_note, 500));
  return jsonb_build_object('ok', true);
exception when unique_violation then
  raise exception 'You already reported this. The admin is checking it.';
end $$;
