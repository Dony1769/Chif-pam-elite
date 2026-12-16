-- ChifPam Next — conversion CP → HTG, journal du portefeuille et ajustements admin
-- Date: 2026-12-30

BEGIN;

CREATE TABLE IF NOT EXISTS public.chifpam_wallet_ledger (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delta_htg numeric(14, 2) NOT NULL CHECK (delta_htg <> 0),
  balance_after numeric(14, 2) NOT NULL,
  source text NOT NULL,
  reference text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chifpam_wallet_ledger_user_idx
  ON public.chifpam_wallet_ledger (user_id, created_at DESC);

ALTER TABLE public.chifpam_wallet_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chifpam_wallet_ledger_select_own" ON public.chifpam_wallet_ledger;
CREATE POLICY "chifpam_wallet_ledger_select_own" ON public.chifpam_wallet_ledger
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.chifpam_wallet_ledger FROM PUBLIC, anon;
GRANT SELECT ON public.chifpam_wallet_ledger TO authenticated;

CREATE OR REPLACE FUNCTION public.chifpam_wallet_config()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rate numeric;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT coalesce(valeur, 0) INTO v_rate FROM public.config_economie WHERE cle = 'taux_retrait_cp_vers_htg';
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  RETURN jsonb_build_object(
    'rate_htg_per_cp', coalesce(v_rate, 0),
    'min_cp', 17,
    'balance_cp', coalesce(v_profile.jetons_cp, 0),
    'balance_htg', coalesce(v_profile.balance, 0),
    'locked_htg', coalesce(v_profile.locked_balance, 0)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_convert_cp(p_cp bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cp bigint := floor(coalesce(p_cp, 0));
  v_rate numeric;
  v_htg numeric;
  v_balance_cp bigint;
  v_balance_htg numeric;
  v_debit jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF v_cp < 17 THEN
    RAISE EXCEPTION 'Minimum 17 CP par conversion';
  END IF;
  SELECT coalesce(valeur, 0) INTO v_rate FROM public.config_economie WHERE cle = 'taux_retrait_cp_vers_htg';
  IF coalesce(v_rate, 0) <= 0 THEN
    RAISE EXCEPTION 'Taux de conversion indisponible';
  END IF;
  v_htg := round(v_cp * v_rate, 2);
  IF v_htg <= 0 THEN
    RAISE EXCEPTION 'Montant converti trop faible';
  END IF;

  v_debit := public.cp_debit(v_uid, v_cp, 'conversion', 'cp_htg', 'convert:' || gen_random_uuid()::text);
  v_balance_cp := coalesce((v_debit->>'balance')::bigint, 0);

  UPDATE public.profiles
     SET balance = coalesce(balance, 0) + v_htg
   WHERE id = v_uid
   RETURNING balance INTO v_balance_htg;

  INSERT INTO public.chifpam_wallet_ledger (user_id, delta_htg, balance_after, source, reference, metadata)
  VALUES (v_uid, v_htg, v_balance_htg, 'conversion_cp', 'cp:' || v_cp, jsonb_build_object('cp', v_cp, 'rate', v_rate));

  RETURN jsonb_build_object(
    'cp_debited', v_cp,
    'htg_credited', v_htg,
    'rate', v_rate,
    'balance_cp', v_balance_cp,
    'balance_htg', v_balance_htg
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_wallet_history()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', l.id,
      'delta_htg', l.delta_htg,
      'balance_after', l.balance_after,
      'source', l.source,
      'reference', l.reference,
      'created_at', l.created_at
    ) ORDER BY l.created_at DESC)
    FROM (
      SELECT * FROM public.chifpam_wallet_ledger
       WHERE user_id = v_uid
       ORDER BY created_at DESC
       LIMIT 50
    ) l
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_admin_set_balance(p_user uuid, p_new_balance numeric, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old numeric;
  v_new numeric := round(coalesce(p_new_balance, 0), 2);
  v_delta numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  IF p_user IS NULL OR v_new < 0 THEN
    RAISE EXCEPTION 'Solde invalide';
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Motif obligatoire';
  END IF;

  SELECT balance INTO v_old FROM public.profiles WHERE id = p_user FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil introuvable';
  END IF;
  v_delta := v_new - coalesce(v_old, 0);
  IF v_delta = 0 THEN
    RETURN jsonb_build_object('changed', false, 'balance', v_new);
  END IF;

  UPDATE public.profiles SET balance = v_new WHERE id = p_user;
  INSERT INTO public.chifpam_wallet_ledger (user_id, delta_htg, balance_after, source, reference, metadata)
  VALUES (p_user, v_delta, v_new, 'admin_adjustment', null, jsonb_build_object('reason', left(p_reason, 500), 'admin', auth.uid()));

  RETURN jsonb_build_object('changed', true, 'balance', v_new, 'delta', v_delta);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_admin_adjust_cp(p_user uuid, p_delta bigint, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_delta bigint := coalesce(p_delta, 0);
  v_result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  IF p_user IS NULL OR v_delta = 0 THEN
    RAISE EXCEPTION 'Ajustement invalide';
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Motif obligatoire';
  END IF;

  IF v_delta > 0 THEN
    v_result := public.cp_credit(p_user, v_delta, 'admin_adjustment', 'admin', 'admin:' || gen_random_uuid()::text, 'platform',
      jsonb_build_object('reason', left(p_reason, 500), 'admin', auth.uid()));
  ELSE
    v_result := public.cp_debit(p_user, abs(v_delta), 'admin_adjustment', 'admin', 'admin:' || gen_random_uuid()::text,
      jsonb_build_object('reason', left(p_reason, 500), 'admin', auth.uid()));
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.chifpam_wallet_config() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_convert_cp(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_wallet_history() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_admin_set_balance(uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_admin_adjust_cp(uuid, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chifpam_wallet_config() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_convert_cp(bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_wallet_history() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_admin_set_balance(uuid, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_admin_adjust_cp(uuid, bigint, text) TO authenticated, service_role;

COMMIT;
