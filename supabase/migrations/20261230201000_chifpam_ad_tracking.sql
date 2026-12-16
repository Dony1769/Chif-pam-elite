-- ChifPam Next — tracking Monetag : subid dans le Direct Link et postback valued
-- Date: 2026-12-30
--
-- Le Direct Link doit transporter le ymid de la session pour que le postback
-- puisse la retrouver. Le postback accepte event_type=valued ou
-- reward_event_type=valued.

BEGIN;

CREATE OR REPLACE FUNCTION public.ad_start_session(p_campaign_key text, p_ip_hash text DEFAULT NULL::text, p_ua_hash text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign public.ad_campaigns%ROWTYPE;
  v_last timestamptz;
  v_today integer;
  v_nonce text;
  v_ymid text;
  v_url text;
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
  v_ymid := 'cp_' || v_nonce;
  v_url := v_campaign.url;
  IF v_url IS NOT NULL AND length(v_url) > 0 THEN
    v_url := v_url || CASE WHEN position('?' in v_url) = 0 THEN '?' ELSE '&' END || 'subid=' || v_ymid;
  END IF;

  INSERT INTO public.ad_sessions (user_id, campaign_id, kind, nonce, ymid, reward_cp, ip_hash, ua_hash)
  VALUES (v_uid, v_campaign.id, v_campaign.kind, v_nonce, v_ymid, v_campaign.reward_cp,
          left(p_ip_hash, 64), left(p_ua_hash, 64))
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'session_id', v_id,
    'nonce', v_nonce,
    'ymid', v_ymid,
    'url', v_url,
    'kind', v_campaign.kind,
    'reward_cp', v_campaign.reward_cp,
    'expires_in', 900
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ad_postback_reward(p_ymid text, p_event_type text, p_reward_event_type text, p_estimated_price numeric, p_raw jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_session public.ad_sessions%ROWTYPE;
  v_campaign public.ad_campaigns%ROWTYPE;
  v_reward integer := 0;
  v_valued text := coalesce(nullif(p_reward_event_type, ''), nullif(p_event_type, ''));
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Réservé au serveur';
  END IF;

  INSERT INTO public.ad_postbacks (ymid, event_type, reward_event_type, estimated_price, raw)
  VALUES (p_ymid, p_event_type, p_reward_event_type, p_estimated_price, coalesce(p_raw, '{}'::jsonb))
  ON CONFLICT (provider, ymid, event_type, reward_event_type) DO NOTHING;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'duplicate');
  END IF;

  SELECT * INTO v_session FROM public.ad_sessions WHERE ymid = p_ymid FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'unknown_session');
  END IF;

  UPDATE public.ad_postbacks SET session_id = v_session.id WHERE ymid = p_ymid;

  SELECT * INTO v_campaign FROM public.ad_campaigns WHERE id = v_session.campaign_id;

  IF v_valued <> 'valued' OR v_campaign.reward_cp <= 0 THEN
    UPDATE public.ad_sessions SET status = 'rejected' WHERE id = v_session.id AND status IN ('started', 'returned');
    RETURN jsonb_build_object('status', 'not_valued');
  END IF;

  IF v_session.status = 'verified' THEN
    RETURN jsonb_build_object('status', 'already_rewarded');
  END IF;

  IF v_session.expires_at < now() - interval '7 days' THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  PERFORM public.cp_credit(v_session.user_id, v_campaign.reward_cp, 'ad_reward', v_session.id::text,
    'ad:' || v_session.id, 'user_rewards',
    jsonb_build_object('campaign', v_campaign.campaign_key, 'estimated_price', p_estimated_price));

  v_reward := v_campaign.reward_cp;
  UPDATE public.ad_sessions
     SET status = 'verified', verified_at = now(), reward_cp = v_reward
   WHERE id = v_session.id;

  PERFORM public.chifpam_notify(v_session.user_id, 'Récompense sponsorisée', v_reward || ' CP crédités après confirmation du partenaire.', 'success', '/client/sponsors');

  RETURN jsonb_build_object('status', 'rewarded', 'reward_cp', v_reward);
END;
$function$;

COMMIT;
