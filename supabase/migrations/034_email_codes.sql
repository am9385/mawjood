-- 1.1: codes go to the email of the account, never to a page that anybody can open.
-- The functions that make a code are only for the edge function "account" (service role), which sends the email.
-- The shared demo accounts (01000000000 to 01000000099) need no email and no code.
alter table public.users add column email text, add column email_verified boolean not null default false;
alter table public.sms_codes add column email text;
alter table public.sms_codes drop constraint sms_codes_purpose_check;
alter table public.sms_codes add constraint sms_codes_purpose_check check (purpose in ('verify', 'reset', 'email'));

-- the demo phone shows messages of demo numbers only, and only demo numbers get such messages
delete from public.sms_outbox where not public._is_demo(phone);
create or replace function public._sms(p_phone text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into public.sms_outbox (phone, body) select p_phone, p_body where public._is_demo(p_phone);
$$;
create or replace function public.demo_sms_inbox(p_phone text)
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('body', body, 'at', created_at) order by created_at desc), '[]')
    from (select * from public.sms_outbox where phone = p_phone and public._is_demo(p_phone) order by created_at desc limit 5) x;
$$;

create function public._email(p_email text) returns text
language plpgsql immutable set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if length(e) > 120 or e !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'Write a correct email address.'; end if;
  return e;
end $$;

create function public._needs_email(u public.users) returns boolean
language sql stable set search_path = public as $$ select not u.email_verified and not public._is_demo(u.phone) $$;

drop function public._new_code(text, text);
create function public._new_code(p_phone text, p_purpose text, p_email text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare last timestamptz; c text := lpad((floor(random() * 1000000))::int::text, 6, '0');
begin
  select max(created_at) into last from public.sms_codes where phone = p_phone and purpose = p_purpose;
  if last > now() - interval '60 seconds' then                                                    -- 1.3
    raise exception 'Please wait % seconds before asking for a new code.', 60 - extract(epoch from now() - last)::int;
  end if;
  update public.sms_codes set used = true where phone = p_phone and purpose = p_purpose and not used;
  insert into public.sms_codes (phone, code, purpose, email) values (p_phone, c, p_purpose, p_email);
  return jsonb_build_object('email', p_email, 'code', c, 'purpose', p_purpose);
end $$;

drop function public._check_code(text, text, text);
create function public._check_code(p_phone text, p_code text, p_purpose text) returns text               -- returns the email the code went to
language plpgsql security definer set search_path = public as $$
declare r public.sms_codes;
begin
  select * into r from public.sms_codes
   where phone = p_phone and purpose = p_purpose and not used order by created_at desc, id desc limit 1 for update;
  if not found or r.code <> p_code then raise exception 'The code is not correct.'; end if;
  if r.created_at < now() - interval '5 minutes' then                         -- 1.2, 2.7
    raise exception 'The code is older than 5 minutes. Ask for a new code.';
  end if;
  update public.sms_codes set used = true where id = r.id;
  return r.email;
end $$;

-- an account that was never opened with a code does not block its phone number (maybe the email had a mistake)
create function public._free_phone(p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public._is_demo(p_phone) then raise exception 'This number is kept for the demo. Use your own phone number.'; end if;
  delete from public.users where phone = p_phone and not phone_verified and not email_verified;
  if exists (select 1 from public.users where phone = p_phone) then raise exception 'This phone number already has an account.'; end if;
end $$;

drop function public.register_patient(text, text, text, text);
create function public.register_patient(p_name text, p_phone text, p_area text, p_password text, p_email text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare mail text := public._email(p_email);
begin                                                                          -- 1.1
  if coalesce(trim(p_name), '') = '' then raise exception 'Write your name.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  if coalesce(p_phone, '') !~ '^01[0-9]{9}$' then raise exception 'The phone number must be 11 digits and start with 01.'; end if;
  perform public._free_phone(p_phone);
  insert into public.users (full_name, phone, area, role, pass_hash, email)
  values (trim(p_name), p_phone, p_area, 'patient', crypt(p_password, gen_salt('bf')), mail);
  return public._new_code(p_phone, 'verify', mail);
end $$;

drop function public.resend_code(text);
create function public.resend_code(p_phone text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin                                                                          -- 1.3
  select * into u from public.users where phone = p_phone and not phone_verified and not email_verified and email is not null;
  if not found then raise exception 'There is no unverified account with this phone number.'; end if;
  return public._new_code(p_phone, 'verify', u.email);
end $$;

drop function public.verify_phone(text, text);
create function public.verify_account(p_phone text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users; mail text := public._check_code(p_phone, p_code, 'verify');
begin
  update public.users set email = mail, email_verified = true where phone = p_phone returning * into u;
  return jsonb_build_object('token', public._new_session(u.id), 'role', u.role, 'name', u.full_name, 'needs_email', false);
end $$;

drop function public.request_reset(text);
create function public.request_reset(p_phone text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin                                                                          -- 2.5
  if public._is_demo(p_phone) then raise exception 'The password of a shared demo account can not be reset.'; end if;
  select * into u from public.users where phone = p_phone and email_verified;
  if not found then return '{}'; end if;                                       -- the page gives the same answer for every number
  return public._new_code(p_phone, 'reset', u.email);
end $$;

create function public.start_email(p_token text, p_email text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  if public._is_demo(u.phone) then raise exception 'A shared demo account needs no email.'; end if;
  return public._new_code(u.phone, 'email', public._email(p_email));
end $$;

create function public.confirm_email(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token); mail text;
begin
  mail := public._check_code(u.phone, p_code, 'email');
  update public.users set email = mail, email_verified = true where id = u.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.login(p_phone text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin                                                                          -- 2.1
  select * into u from public.users where phone = p_phone;
  if not found then raise exception 'Wrong phone number or password.'; end if;
  if u.locked_until is not null and u.locked_until > now() then                 -- 2.4
    raise exception 'This account is locked for % more minutes after 5 wrong attempts.',
      ceil(extract(epoch from u.locked_until - now()) / 60);
  end if;
  if u.pass_hash <> crypt(p_password, u.pass_hash) then
    if u.failed_logins + 1 >= 5 then
      update public.users set failed_logins = 0, locked_until = now() + interval '15 minutes' where id = u.id;
      return jsonb_build_object('error', 'Wrong password 5 times. The account is locked for 15 minutes.');
    end if;
    update public.users set failed_logins = failed_logins + 1 where id = u.id;
    return jsonb_build_object('error', 'Wrong phone number or password.');
  end if;
  if not u.phone_verified and not u.email_verified then
    return jsonb_build_object('error', 'Please write the code we sent to your email first.', 'verify', true);
  end if;
  update public.users set failed_logins = 0, locked_until = null where id = u.id;
  return jsonb_build_object('token', public._new_session(u.id), 'role', u.role, 'name', u.full_name, 'needs_email', public._needs_email(u));
end $$;

create or replace function public.me(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token);
begin
  return jsonb_build_object('id', u.id, 'name', u.full_name, 'phone', u.phone, 'area', u.area, 'role', u.role,
                            'email', case when u.email_verified then u.email end, 'needs_email', public._needs_email(u));
end $$;

-- two notifications of the same moment: the newer one is always first
create or replace function public.my_notifications(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token); res jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'is_read', is_read, 'at', created_at)
            order by created_at desc, id desc), '[]') into res
    from (select * from public.notifications where user_id = u.id order by created_at desc, id desc limit 30) x;
  update public.notifications set is_read = true where user_id = u.id and not is_read;
  return res;
end $$;

revoke all on function public._email(text), public._needs_email(public.users), public._new_code(text, text, text), public._check_code(text, text, text),
  public._free_phone(text), public.register_patient(text, text, text, text, text), public.resend_code(text), public.request_reset(text),
  public.start_email(text, text), public.verify_account(text, text), public.confirm_email(text, text) from public, anon, authenticated;
grant execute on function public.register_patient(text, text, text, text, text), public.resend_code(text), public.request_reset(text),
  public.start_email(text, text) to service_role;
grant execute on function public.verify_account(text, text), public.confirm_email(text, text) to anon, authenticated;
