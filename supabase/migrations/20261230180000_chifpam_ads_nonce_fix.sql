-- ChifPam Next — nonce publicitaire sans dépendance pgcrypto
-- Date: 2026-12-30
-- Le schéma `public` n'expose pas gen_random_bytes() : on utilise gen_random_uuid(),
-- disponible dans pg_catalog sur PostgreSQL 13+.

BEGIN;

CREATE OR REPLACE FUNCTION public.ad_start_session(
  p_campaign_key text,
  p_ip_hash text DEFAULT NULL,
  p_ua_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign public.ad_campaigns%ROWTYPE;
  v_last timestamptz;
  v_today integer;
  v_nonce text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT * INTO v_campaign FROM public.ad_campaigns
   WHERE campaign_key = p_campaign_key AND active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campagne indisponible';
  END IF;
  IF v_campaign.kind = 'direct_link' AND (v_campaign.url IS NULL OR length(v_campaign.url) = 0) THEN
    RAISE EXCEPTION 'Lien sponsorisé indisponible';
  END IF;

  SELECT max(started_at) INTO v_last FROM public.ad_sessions
   WHERE user_id = v_uid AND campaign_id = v_campaign.id;
  IF v_last IS NOT NULL AND v_last > now() - make_interval(secs => v_campaign.cooldown_seconds) THEN
    RAISE EXCEPTION 'Patience : réessayez dans % secondes',
      ceil(extract(epoch FROM (v_last + make_interval(secs => v_campaign.cooldown_seconds) - now())))::integer;
  END IF;

  SELECT count(*) INTO v_today FROM public.ad_sessions
   WHERE user_id = v_uid AND campaign_id = v_campaign.id AND started_at >= date_trunc('day', now());
  IF v_today >= v_campaign.daily_limit THEN
    RAISE EXCEPTION 'Limite quotidienne atteinte pour cette offre';
  END IF;

  v_nonce := replace(gen_random_uuid()::text, '-', '');
  INSERT INTO public.ad_sessions (user_id, campaign_id, kind, nonce, ymid, reward_cp, ip_hash, ua_hash)
  VALUES (v_uid, v_campaign.id, v_campaign.kind, v_nonce, 'cp_' || v_nonce, v_campaign.reward_cp,
          left(p_ip_hash, 64), left(p_ua_hash, 64))
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'session_id', v_id,
    'nonce', v_nonce,
    'ymid', 'cp_' || v_nonce,
    'url', v_campaign.url,
    'kind', v_campaign.kind,
    'reward_cp', v_campaign.reward_cp,
    'expires_in', 900
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ad_start_session(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ad_start_session(text, text, text) TO authenticated;

COMMIT;
