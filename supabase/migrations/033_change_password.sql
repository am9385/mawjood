-- 033: a logged-in user changes his password (old password + new one). The shared demo patient and
-- pharmacist keep Mawjood2026 for the graders; the admin can change his. Other sessions of the user end.
create or replace function public.change_password(p_token text, p_old text, p_new text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.users;
begin
  u := public._me(p_token);
  if u.role <> 'admin' and public._is_demo(u.phone) then
    raise exception 'The password of a shared demo account can not be changed.';
  end if;
  if u.pass_hash <> crypt(coalesce(p_old, ''), u.pass_hash) then raise exception 'Your current password is not right.'; end if;
  if length(coalesce(p_new, '')) < 8 then raise exception 'The new password must have at least 8 characters.'; end if;
  if p_new = p_old then raise exception 'The new password must be different from the current one.'; end if;
  update public.users set pass_hash = crypt(p_new, gen_salt('bf')), failed_logins = 0, locked_until = null where id = u.id;
  delete from public.sessions where user_id = u.id and token <> p_token;      -- other devices log in again
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.change_password(text, text, text) from public, anon, authenticated;
grant execute on function public.change_password(text, text, text) to anon, authenticated;
