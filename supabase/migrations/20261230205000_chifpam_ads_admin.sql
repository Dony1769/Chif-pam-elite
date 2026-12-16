-- ChifPam Next — contrôle admin des campagnes publicitaires
-- Date: 2026-12-30

BEGIN;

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
  IF NOT public.is_admin() THEN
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

REVOKE ALL ON FUNCTION public.chifpam_admin_set_ad_campaign(text, boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chifpam_admin_set_ad_campaign(text, boolean, integer) TO authenticated, service_role;

COMMIT;
