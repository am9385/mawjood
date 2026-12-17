-- 026: prescription alternatives match the active ingredient and strength however they are written ("200mg" = "200 mg")
do $$
declare d text;
begin
  d := pg_get_functiondef('public.prescription_plan(text, jsonb, double precision, double precision)'::regprocedure);
  if position('m2.active_ingredient = m.active_ingredient and m2.strength = m.strength' in d) = 0 then
    raise exception 'prescription_plan changed; update by hand';
  end if;
  d := replace(d, 'm2.active_ingredient = m.active_ingredient and m2.strength = m.strength',
               'lower(m2.active_ingredient) = lower(m.active_ingredient) and public._norm_strength(m2.strength) = public._norm_strength(m.strength)');
  execute d;
end $$;
