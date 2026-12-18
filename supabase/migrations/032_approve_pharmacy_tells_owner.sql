-- 032: approving or rejecting a pharmacy tells its owner by SMS and by a notification (5.1 - 5.3)
create or replace function public.verify_pharmacy(p_token text, p_id uuid, p_approve boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare ph text; owner uuid; pname text; n int;
begin
  perform public._need(p_token, 'admin');
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Please write the reason of the rejection.'; end if;
  update public.pharmacies set status = case when p_approve then 'approved' else 'rejected' end,       -- 5.1, 5.2
         reject_reason = case when p_approve then null else p_reason end
   where id = p_id and status = 'pending'
  returning owner_id, name into owner, pname;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'This registration is not pending any more.'; end if;
  select phone into ph from public.users where id = owner;
  if p_approve then
    perform public._sms(ph, 'Mawjood: your pharmacy ' || pname || ' was approved. Log in with your mobile number to update your stock.');
    perform public._notify(owner, 'Pharmacy approved', pname || ' was approved. Patients can find it now. Update your stock to receive orders.');
  else
    perform public._sms(ph, 'Mawjood: your pharmacy registration was rejected. Reason: ' || p_reason);   -- 5.3
    perform public._notify(owner, 'Registration rejected', 'Reason: ' || p_reason);
  end if;
  return jsonb_build_object('ok', true);
end $function$;
