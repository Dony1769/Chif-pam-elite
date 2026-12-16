-- ChifPam Next — les RPC admin acceptent le service_role (actions serveur)
-- Date: 2026-12-30
BEGIN;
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
  IF auth.role() <> 'service_role' AND NOT public.is_admin() THEN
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
  IF auth.role() <> 'service_role' AND NOT public.is_admin() THEN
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

CREATE OR REPLACE FUNCTION public.chifpam_admin_set_ad_campaign(p_key text, p_active boolean, p_reward_cp integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign public.ad_campaigns%ROWTYPE;
  v_reward integer := greatest(coalesce(p_reward_cp, 0), 0);
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  IF p_key IS NULL OR length(trim(p_key)) = 0 THEN
    RAISE EXCEPTION 'Campagne invalide';
  END IF;
  IF v_reward > 3 THEN
    RAISE EXCEPTION 'Récompense maximale : 3 CP par action';
  END IF;

  SELECT * INTO v_campaign FROM public.ad_campaigns WHERE campaign_key = p_key FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campagne introuvable';
  END IF;

  UPDATE public.ad_campaigns
     SET active = coalesce(p_active, active),
         reward_cp = CASE WHEN kind = 'direct_link' THEN 0 ELSE v_reward END
   WHERE id = v_campaign.id
   RETURNING * INTO v_campaign;

  RETURN jsonb_build_object(
    'campaign_key', v_campaign.campaign_key,
    'kind', v_campaign.kind,
    'active', v_campaign.active,
    'reward_cp', v_campaign.reward_cp
  );
END;
$$;
REVOKE ALL ON FUNCTION public.chifpam_admin_set_balance(uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_admin_adjust_cp(uuid, bigint, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_admin_set_ad_campaign(text, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chifpam_admin_set_balance(uuid, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_admin_adjust_cp(uuid, bigint, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_admin_set_ad_campaign(text, boolean, integer) TO authenticated, service_role;
COMMIT;
