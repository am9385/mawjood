-- 1.2: a code can not be guessed: 5 wrong tries, a limit of codes per phone and per email, real random numbers, only a hash is saved.
-- 1.3: a password reset ends every session of the account.
-- A wrong code RETURNS an error and does not raise one, because a raised error would also undo the counting of the try.
delete from public.sms_codes;                                                   -- they work for 5 minutes only
alter table public.sms_codes drop column code;
alter table public.sms_codes add column code_hash text not null, add column tries int not null default 0;
create index on public.sms_codes (phone, purpose, created_at);
create index on public.sms_codes (email, created_at);

-- p_email null: nobody gets this code. It is only counted, so an unknown phone answers exactly like a known one.
create or replace function public._new_code(p_phone text, p_purpose text, p_email text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare last timestamptz; hour_n int; day_n int;
  c text := lpad(((('x' || encode(gen_random_bytes(6), 'hex'))::bit(48)::bigint) % 1000000)::text, 6, '0');
begin
  perform pg_advisory_xact_lock(hashtext('code ' || p_phone));                  -- two requests at the same moment count one after the other
  delete from public.sms_codes where created_at < now() - interval '2 days';
  select max(created_at) into last from public.sms_codes where phone = p_phone and purpose = p_purpose;
  if last > now() - interval '60 seconds' then                                                    -- 1.3
    raise exception 'Please wait % seconds before asking for a new code.', greatest(1, 60 - extract(epoch from now() - last)::int);
  end if;
  select count(*) filter (where created_at > now() - interval '1 hour'), count(*) into hour_n, day_n
    from public.sms_codes where phone = p_phone and created_at > now() - interval '24 hours';
  if hour_n >= 5 or day_n >= 10 then raise exception 'Too many codes for this account today. Try again later.'; end if;
  if p_email is not null then
    select count(*) filter (where created_at > now() - interval '1 hour'), count(*) into hour_n, day_n
      from public.sms_codes where email = p_email and created_at > now() - interval '24 hours';
    if hour_n >= 5 or day_n >= 10 then raise exception 'Too many codes for this account today. Try again later.'; end if;
  end if;
  update public.sms_codes set used = true where phone = p_phone and purpose = p_purpose and not used;
  insert into public.sms_codes (phone, code_hash, purpose, email) values (p_phone, crypt(c, gen_salt('bf')), p_purpose, p_email);
  if p_email is null then return '{}'; end if;
  return jsonb_build_object('email', p_email, 'code', c, 'purpose', p_purpose);
end $$;

drop function public._check_code(text, text, text);
create function public._check_code(p_phone text, p_code text, p_purpose text) returns jsonb              -- {email} or {error}
language plpgsql security definer set search_path = public, extensions as $$
declare r public.sms_codes;
begin
  select * into r from public.sms_codes
   where phone = p_phone and purpose = p_purpose and not used order by created_at desc, id desc limit 1 for update;
  if not found then return jsonb_build_object('error', 'The code is not correct.'); end if;
  if r.created_at < now() - interval '5 minutes' then                           -- 1.2, 2.7
    return jsonb_build_object('error', 'The code is older than 5 minutes. Ask for a new code.');
  end if;
  if r.email is null or r.code_hash <> crypt(coalesce(p_code, ''), r.code_hash) then
    update public.sms_codes set tries = tries + 1, used = (tries + 1 >= 5) where id = r.id;
    if r.tries + 1 >= 5 then return jsonb_build_object('error', 'Wrong code 5 times. Ask for a new code.'); end if;
    return jsonb_build_object('error', 'The code is not correct.');
  end if;
  update public.sms_codes set used = true where id = r.id;
  return jsonb_build_object('email', r.email);
end $$;

create or replace function public.verify_account(p_phone text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users; r jsonb := public._check_code(p_phone, p_code, 'verify');
begin
  if r ? 'error' then return r; end if;
  update public.users set email = r->>'email', email_verified = true where phone = p_phone returning * into u;
  return jsonb_build_object('token', public._new_session(u.id), 'role', u.role, 'name', u.full_name, 'needs_email', false);
end $$;

create or replace function public.confirm_email(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users := public._me(p_token); r jsonb;
begin
  r := public._check_code(u.phone, p_code, 'email');
  if r ? 'error' then return r; end if;
  update public.users set email = r->>'email', email_verified = true where id = u.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.reset_password(p_phone text, p_code text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb; uid uuid;
begin                                                                          -- 2.6, 2.7
  if public._is_demo(p_phone) then raise exception 'The password of a shared demo account can not be reset.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'The password must have at least 8 characters.'; end if;
  r := public._check_code(p_phone, p_code, 'reset');
  if r ? 'error' then return r; end if;
  update public.users set pass_hash = crypt(p_password, gen_salt('bf')), failed_logins = 0, locked_until = null
   where phone = p_phone returning id into uid;
  delete from public.sessions where user_id = uid;                              -- whoever was inside must log in with the new password
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.request_reset(p_phone text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare mail text;
begin                                                                          -- 2.5
  if coalesce(p_phone, '') !~ '^01[0-9]{9}$' then raise exception 'The phone number must be 11 digits and start with 01.'; end if;
  if public._is_demo(p_phone) then raise exception 'The password of a shared demo account can not be reset.'; end if;
  select email into mail from public.users where phone = p_phone and email_verified;
  return public._new_code(p_phone, 'reset', mail);                              -- the same answer and the same limits for every number
end $$;

revoke all on function public._check_code(text, text, text), public._new_code(text, text, text) from public, anon, authenticated;
