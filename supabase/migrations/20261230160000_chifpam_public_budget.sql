-- ChifPam Next — transparence du budget de récompenses
-- Date: 2026-12-30

BEGIN;

CREATE OR REPLACE FUNCTION public.cp_budget_public()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    (SELECT jsonb_build_object(
       'funded_cp', funded_cp,
       'spent_cp', spent_cp,
       'remaining_cp', greatest(funded_cp - spent_cp, 0),
       'updated_at', updated_at
     ) FROM public.cp_budget WHERE bucket = 'user_rewards'),
    jsonb_build_object('funded_cp', 0, 'spent_cp', 0, 'remaining_cp', 0, 'updated_at', null)
  );
$$;

REVOKE ALL ON FUNCTION public.cp_budget_public() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cp_budget_public() TO authenticated;

COMMIT;
