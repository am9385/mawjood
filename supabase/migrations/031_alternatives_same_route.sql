-- 031: an alternative must treat the same problem in the same way. Besides the same active ingredient (and strength),
-- it must reach the body the same way: Avalox tablets are not replaced by Vigamox eye drops, and Daktarin cream
-- (skin) is not replaced by Daktarin oral gel (mouth), even when the ingredient and the strength match.
create or replace function public._route(p_form text)
returns text language sql immutable set search_path = public as $$
  select case
    when p_form ~* 'eye' then 'eye'
    when p_form ~* 'ear' then 'ear'
    when p_form ~* 'nasal' then 'nose'
    when p_form ~* 'inhal' then 'lungs'
    when p_form ~* 'oral gel|mouth|lozenge' then 'mouth'
    when p_form ~* 'cream|ointment|lotion|^gel$|topical|^spray$' then 'skin'
    when p_form ~* 'inj|vial|pen' then 'injection'
    when p_form ~* 'supp' then 'rectal'
    when p_form ~* 'vaginal' then 'vaginal'
    else 'by mouth' end      -- tablets, capsules, effervescent, sachets, syrup, suspension, solution, oral drops, oral ampoules
$$;

-- add the same-route condition to every place that picks an alternative
do $$
declare f text; d text;
begin
  foreach f in array array['public._alternatives(bigint,double precision,double precision,double precision)',
                           'public._other_strengths(bigint,double precision,double precision)',
                           'public.prescription_plan(text,jsonb,double precision,double precision)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := replace(d, 'public._norm_strength(m.strength) = public._norm_strength(o.strength)',
                    'public._norm_strength(m.strength) = public._norm_strength(o.strength) and public._route(m.form) = public._route(o.form)');
    d := replace(d, 'public._norm_strength(m.strength) <> public._norm_strength(o.strength)',
                    'public._norm_strength(m.strength) <> public._norm_strength(o.strength) and public._route(m.form) = public._route(o.form)');
    d := replace(d, 'public._norm_strength(m2.strength) = public._norm_strength(m.strength)',
                    'public._norm_strength(m2.strength) = public._norm_strength(m.strength) and public._route(m2.form) = public._route(m.form)');
    execute d;
  end loop;
end $$;
