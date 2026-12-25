-- 1.7: helpers that start with _ are for the other functions only, and the first version of save_medicine is gone.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
            where p.pronamespace = 'public'::regnamespace and left(p.proname, 1) = '_' and p.prokind = 'f' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
drop function if exists public.save_medicine(text, bigint, text, text, text, text, boolean, text, text);
