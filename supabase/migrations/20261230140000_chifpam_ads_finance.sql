-- ChifPam Next — publicité vérifiée, missions sponsorisées et grand livre des revenus
-- Date: 2026-12-30
--
-- Règle économique : 65 % créateurs, 25 % utilisateurs, 10 % ChifPam,
-- calculés sur le net réellement encaissé et éligible. La part utilisateurs
-- alimente un budget CP ; aucune récompense ne peut dépasser ce budget.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Campagnes publicitaires
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_key text NOT NULL UNIQUE,
  name text NOT NULL,
  provider text NOT NULL DEFAULT 'monetag',
  kind text NOT NULL CHECK (kind IN ('direct_link', 'rewarded_postback')),
  url text,
  placement text NOT NULL DEFAULT 'sponsors',
  reward_cp smallint NOT NULL DEFAULT 0 CHECK (reward_cp BETWEEN 0 AND 3),
  daily_limit integer NOT NULL DEFAULT 5 CHECK (daily_limit > 0),
  cooldown_seconds integer NOT NULL DEFAULT 60 CHECK (cooldown_seconds >= 0),
  active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.ad_campaigns (campaign_key, name, provider, kind, url, placement, reward_cp, daily_limit, cooldown_seconds, active, notes)
VALUES
  ('monetag-direct', 'Visite sponsorisée Monetag', 'monetag', 'direct_link', 'https://uplcm.com/4/12502641', 'sponsors', 0, 6, 120, true,
   'SmartLink officiel. Aucune récompense CP : Monetag ne propose pas de format récompensé sur le web.'),
  ('monetag-rewarded', 'Interstitiel récompensé Monetag', 'monetag', 'rewarded_postback', NULL, 'sponsors', 3, 10, 0, false,
   'À activer uniquement après configuration de la zone récompensée et du postback dans le tableau de bord Monetag.')
ON CONFLICT (campaign_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.ad_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL,
  nonce text NOT NULL UNIQUE,
  ymid text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'returned', 'verified', 'rejected', 'expired')),
  started_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  verified_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  duration_seconds integer,
  reward_cp smallint NOT NULL DEFAULT 0,
  ip_hash text,
  ua_hash text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_ad_sessions_user ON public.ad_sessions(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_sessions_ymid ON public.ad_sessions(ymid);

CREATE TABLE IF NOT EXISTS public.ad_postbacks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL DEFAULT 'monetag',
  ymid text,
  event_type text,
  reward_event_type text,
  estimated_price numeric,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  session_id uuid REFERENCES public.ad_sessions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, ymid, event_type, reward_event_type)
);

CREATE TABLE IF NOT EXISTS public.ad_consents (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  popunder boolean NOT NULL DEFAULT false,
  personalized boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sponsor_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  sponsor text NOT NULL,
  body text NOT NULL,
  question text NOT NULL,
  options jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4),
  correct_index smallint NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  reward_cp smallint NOT NULL DEFAULT 2 CHECK (reward_cp BETWEEN 1 AND 3),
  daily_limit integer NOT NULL DEFAULT 1 CHECK (daily_limit > 0),
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sponsor_mission_completions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mission_id uuid NOT NULL REFERENCES public.sponsor_missions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  choice smallint NOT NULL CHECK (choice BETWEEN 0 AND 3),
  is_correct boolean NOT NULL,
  reward_cp smallint NOT NULL DEFAULT 0,
  completion_date date NOT NULL DEFAULT current_date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mission_id, user_id, completion_date)
);

CREATE INDEX IF NOT EXISTS idx_sponsor_completions_user ON public.sponsor_mission_completions(user_id, completion_date DESC);

-- ---------------------------------------------------------------------------
-- 2. Revenus, coûts, répartition
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.revenue_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('ads', 'sponsorship', 'creator', 'other')),
  provider text,
  reference text,
  description text,
  gross_amount numeric(14,2) NOT NULL CHECK (gross_amount >= 0),
  currency text NOT NULL DEFAULT 'USD',
  occurred_on date NOT NULL DEFAULT current_date,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_revenue_events_date ON public.revenue_events(occurred_on DESC);

CREATE TABLE IF NOT EXISTS public.revenue_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES public.revenue_events(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('ad_spend', 'payment_fee', 'tax', 'infra', 'other')),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  notes text,
  incurred_on date NOT NULL DEFAULT current_date,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creator_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  share_bps integer NOT NULL DEFAULT 6500 CHECK (share_bps BETWEEN 0 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.revenue_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE REFERENCES public.revenue_events(id) ON DELETE CASCADE,
  net_amount numeric(14,2) NOT NULL,
  eligible boolean NOT NULL DEFAULT false,
  creator_id uuid REFERENCES public.creator_accounts(id) ON DELETE SET NULL,
  creator_share numeric(14,2) NOT NULL DEFAULT 0,
  user_share numeric(14,2) NOT NULL DEFAULT 0,
  platform_share numeric(14,2) NOT NULL DEFAULT 0,
  cp_budget_added bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creator_earnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES public.creator_accounts(id) ON DELETE CASCADE,
  event_id uuid NOT NULL UNIQUE REFERENCES public.revenue_events(id) ON DELETE CASCADE,
  amount numeric(14,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

-- ---------------------------------------------------------------------------
-- 3. RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_postbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsor_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsor_mission_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_earnings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_campaigns_read ON public.ad_campaigns;
CREATE POLICY ad_campaigns_read ON public.ad_campaigns
  FOR SELECT TO authenticated USING (active OR public.is_admin());

DROP POLICY IF EXISTS ad_sessions_read_own ON public.ad_sessions;
CREATE POLICY ad_sessions_read_own ON public.ad_sessions
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS ad_postbacks_admin ON public.ad_postbacks;
CREATE POLICY ad_postbacks_admin ON public.ad_postbacks
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS ad_consents_read_own ON public.ad_consents;
CREATE POLICY ad_consents_read_own ON public.ad_consents
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS sponsor_missions_admin ON public.sponsor_missions;
CREATE POLICY sponsor_missions_admin ON public.sponsor_missions
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS sponsor_completions_read_own ON public.sponsor_mission_completions;
CREATE POLICY sponsor_completions_read_own ON public.sponsor_mission_completions
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS revenue_events_admin ON public.revenue_events;
CREATE POLICY revenue_events_admin ON public.revenue_events
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS revenue_costs_admin ON public.revenue_costs;
CREATE POLICY revenue_costs_admin ON public.revenue_costs
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS creator_accounts_admin ON public.creator_accounts;
CREATE POLICY creator_accounts_admin ON public.creator_accounts
  FOR SELECT TO authenticated USING (public.is_admin() OR user_id = auth.uid());

DROP POLICY IF EXISTS revenue_allocations_admin ON public.revenue_allocations;
CREATE POLICY revenue_allocations_admin ON public.revenue_allocations
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS creator_earnings_read ON public.creator_earnings;
CREATE POLICY creator_earnings_read ON public.creator_earnings
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (SELECT 1 FROM public.creator_accounts c WHERE c.id = creator_id AND c.user_id = auth.uid())
  );

-- Lecture publique des missions : la fonction ne renvoie jamais correct_index.
CREATE OR REPLACE FUNCTION public.sponsor_missions_list()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'title', title,
    'sponsor', sponsor,
    'body', body,
    'question', question,
    'options', options,
    'reward_cp', reward_cp,
    'daily_limit', daily_limit,
    'ends_at', ends_at
  ) ORDER BY created_at DESC), '[]'::jsonb)
  FROM public.sponsor_missions
  WHERE active = true
    AND starts_at <= now()
    AND (ends_at IS NULL OR ends_at > now());
$$;

REVOKE ALL ON FUNCTION public.sponsor_missions_list() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sponsor_missions_list() TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Consentement et sessions publicitaires
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ad_get_consent()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    (SELECT jsonb_build_object('popunder', popunder, 'personalized', personalized, 'updated_at', updated_at)
       FROM public.ad_consents WHERE user_id = auth.uid()),
    jsonb_build_object('popunder', false, 'personalized', false, 'updated_at', null)
  );
$$;

CREATE OR REPLACE FUNCTION public.ad_set_consent(p_popunder boolean, p_personalized boolean)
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
  INSERT INTO public.ad_consents (user_id, popunder, personalized)
  VALUES (v_uid, coalesce(p_popunder, false), coalesce(p_personalized, false))
  ON CONFLICT (user_id) DO UPDATE
    SET popunder = excluded.popunder,
        personalized = excluded.personalized,
        updated_at = now();
  RETURN public.ad_get_consent();
END;
$$;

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

  v_nonce := encode(gen_random_bytes(16), 'hex');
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

CREATE OR REPLACE FUNCTION public.ad_mark_return(p_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_session public.ad_sessions%ROWTYPE;
  v_duration integer;
BEGIN
  SELECT * INTO v_session FROM public.ad_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.user_id <> v_uid THEN
    RAISE EXCEPTION 'Session introuvable';
  END IF;
  IF v_session.status NOT IN ('started') THEN
    RETURN jsonb_build_object('status', v_session.status, 'duration_seconds', v_session.duration_seconds);
  END IF;

  v_duration := greatest(0, floor(extract(epoch FROM (now() - v_session.started_at)))::integer);
  UPDATE public.ad_sessions
     SET status = 'returned',
         returned_at = now(),
         duration_seconds = v_duration
   WHERE id = p_session_id;

  RETURN jsonb_build_object('status', 'returned', 'duration_seconds', v_duration);
END;
$$;

CREATE OR REPLACE FUNCTION public.ad_session_history(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'campaign', c.name,
    'kind', s.kind,
    'status', s.status,
    'started_at', s.started_at,
    'returned_at', s.returned_at,
    'verified_at', s.verified_at,
    'duration_seconds', s.duration_seconds,
    'reward_cp', s.reward_cp
  ) ORDER BY s.started_at DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM public.ad_sessions
     WHERE user_id = auth.uid()
     ORDER BY started_at DESC
     LIMIT greatest(1, least(coalesce(p_limit, 20), 100))
  ) s
  JOIN public.ad_campaigns c ON c.id = s.campaign_id;
$$;

-- Appelé par le serveur (service_role) depuis /api/ads/postback.
CREATE OR REPLACE FUNCTION public.ad_postback_reward(
  p_ymid text,
  p_event_type text,
  p_reward_event_type text,
  p_estimated_price numeric,
  p_raw jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.ad_sessions%ROWTYPE;
  v_campaign public.ad_campaigns%ROWTYPE;
  v_reward integer := 0;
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

  IF p_reward_event_type <> 'valued' OR v_campaign.reward_cp <= 0 THEN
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
$$;

-- ---------------------------------------------------------------------------
-- 5. Missions sponsorisées (alternative compatible avec les récompenses)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sponsor_claim_mission(
  p_mission_id uuid,
  p_choice smallint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mission public.sponsor_missions%ROWTYPE;
  v_ok boolean;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_choice IS NULL OR p_choice < 0 OR p_choice > 3 THEN
    RAISE EXCEPTION 'Réponse invalide';
  END IF;

  SELECT * INTO v_mission FROM public.sponsor_missions WHERE id = p_mission_id;
  IF NOT FOUND OR NOT v_mission.active
     OR v_mission.starts_at > now()
     OR (v_mission.ends_at IS NOT NULL AND v_mission.ends_at <= now()) THEN
    RAISE EXCEPTION 'Mission indisponible';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sponsor_mission_completions
     WHERE mission_id = p_mission_id AND user_id = v_uid AND completion_date = current_date
  ) THEN
    RAISE EXCEPTION 'Mission déjà tentée aujourd’hui';
  END IF;

  v_ok := (p_choice = v_mission.correct_index);

  IF NOT v_ok THEN
    INSERT INTO public.sponsor_mission_completions (mission_id, user_id, choice, is_correct, reward_cp)
    VALUES (p_mission_id, v_uid, p_choice, false, 0);
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object('correct', false, 'reward_cp', 0, 'balance', v_balance,
                              'message', 'Réponse incorrecte. Retentez demain.');
  END IF;

  PERFORM public.cp_credit(v_uid, v_mission.reward_cp, 'sponsor_mission', p_mission_id::text,
    'sponsor:' || p_mission_id || ':' || v_uid || ':' || current_date,
    'user_rewards', jsonb_build_object('sponsor', v_mission.sponsor));

  INSERT INTO public.sponsor_mission_completions (mission_id, user_id, choice, is_correct, reward_cp)
  VALUES (p_mission_id, v_uid, p_choice, true, v_mission.reward_cp);

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
  RETURN jsonb_build_object('correct', true, 'reward_cp', v_mission.reward_cp, 'balance', v_balance,
                            'message', 'Mission validée.');
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Revenus et répartition 65 / 25 / 10
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._finance_recompute(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event public.revenue_events%ROWTYPE;
  v_costs numeric(14,2);
  v_net numeric(14,2);
  v_creator numeric(14,2);
  v_users numeric(14,2);
  v_platform numeric(14,2);
  v_cp_rate numeric;
  v_cp_total bigint;
  v_prev_cp bigint := 0;
  v_delta bigint;
  v_alloc public.revenue_allocations%ROWTYPE;
  v_creator_id uuid;
BEGIN
  SELECT * INTO v_event FROM public.revenue_events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT coalesce(sum(amount), 0) INTO v_costs FROM public.revenue_costs WHERE event_id = p_event_id;
  v_net := greatest(v_event.gross_amount - v_costs, 0);

  SELECT coalesce(valeur, 250) INTO v_cp_rate FROM public.config_economie WHERE cle = 'cp_par_usd_recompense';
  v_cp_rate := coalesce(v_cp_rate, 250);

  SELECT * INTO v_alloc FROM public.revenue_allocations WHERE event_id = p_event_id FOR UPDATE;
  IF FOUND THEN
    v_prev_cp := v_alloc.cp_budget_added;
    v_creator_id := v_alloc.creator_id;
  END IF;

  v_creator := round(v_net * 0.65, 2);
  v_users := round(v_net * 0.25, 2);
  v_platform := v_net - v_creator - v_users;
  v_cp_total := floor(v_users * v_cp_rate)::bigint;
  v_delta := v_cp_total - v_prev_cp;

  INSERT INTO public.revenue_allocations (event_id, net_amount, eligible, creator_id, creator_share, user_share, platform_share, cp_budget_added)
  VALUES (p_event_id, v_net, v_net > 0, v_creator_id, v_creator, v_users, v_platform, v_cp_total)
  ON CONFLICT (event_id) DO UPDATE
    SET net_amount = excluded.net_amount,
        eligible = excluded.eligible,
        creator_share = excluded.creator_share,
        user_share = excluded.user_share,
        platform_share = excluded.platform_share,
        cp_budget_added = excluded.cp_budget_added,
        updated_at = now();

  IF v_delta <> 0 THEN
    UPDATE public.cp_budget
       SET funded_cp = greatest(spent_cp, funded_cp + v_delta), updated_at = now()
     WHERE bucket = 'user_rewards';
    INSERT INTO public.cp_budget_events (bucket, delta_cp, reason, reference)
    VALUES ('user_rewards', v_delta, 'revenue_share', p_event_id::text);
  END IF;

  IF v_creator_id IS NOT NULL AND v_creator > 0 THEN
    INSERT INTO public.creator_earnings (creator_id, event_id, amount)
    VALUES (v_creator_id, p_event_id, v_creator)
    ON CONFLICT (event_id) DO UPDATE SET amount = excluded.amount;
  ELSIF v_creator_id IS NOT NULL THEN
    DELETE FROM public.creator_earnings WHERE event_id = p_event_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_record_revenue(
  p_source text,
  p_gross numeric,
  p_currency text DEFAULT 'USD',
  p_reference text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_occurred_on date DEFAULT current_date,
  p_creator_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  IF p_gross IS NULL OR p_gross < 0 THEN
    RAISE EXCEPTION 'Montant invalide';
  END IF;
  IF p_source NOT IN ('ads', 'sponsorship', 'creator', 'other') THEN
    RAISE EXCEPTION 'Source invalide';
  END IF;

  INSERT INTO public.revenue_events (source, provider, reference, description, gross_amount, currency, occurred_on, created_by)
  VALUES (p_source, 'monetag', p_reference, p_description, p_gross, coalesce(p_currency, 'USD'), coalesce(p_occurred_on, current_date), v_uid)
  RETURNING id INTO v_id;

  PERFORM public._finance_recompute(v_id);

  IF p_creator_id IS NOT NULL THEN
    UPDATE public.revenue_allocations SET creator_id = p_creator_id, updated_at = now() WHERE event_id = v_id;
    PERFORM public._finance_recompute(v_id);
  END IF;

  RETURN jsonb_build_object('event_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_add_cost(
  p_event_id uuid,
  p_kind text,
  p_amount numeric,
  p_notes text DEFAULT NULL,
  p_incurred_on date DEFAULT current_date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  IF p_amount IS NULL OR p_amount < 0 THEN
    RAISE EXCEPTION 'Montant invalide';
  END IF;
  IF p_kind NOT IN ('ad_spend', 'payment_fee', 'tax', 'infra', 'other') THEN
    RAISE EXCEPTION 'Type de coût invalide';
  END IF;
  IF p_event_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.revenue_events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Revenu introuvable';
  END IF;

  INSERT INTO public.revenue_costs (event_id, kind, amount, notes, incurred_on, created_by)
  VALUES (p_event_id, p_kind, p_amount, p_notes, coalesce(p_incurred_on, current_date), v_uid)
  RETURNING id INTO v_id;

  IF p_event_id IS NOT NULL THEN
    PERFORM public._finance_recompute(p_event_id);
  END IF;

  RETURN jsonb_build_object('cost_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_set_event_creator(p_event_id uuid, p_creator_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  UPDATE public.revenue_allocations SET creator_id = p_creator_id, updated_at = now() WHERE event_id = p_event_id;
  PERFORM public._finance_recompute(p_event_id);
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_create_creator(p_user_id uuid, p_display_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  INSERT INTO public.creator_accounts (user_id, display_name)
  VALUES (p_user_id, coalesce(nullif(trim(p_display_name), ''), 'Créateur'))
  ON CONFLICT (user_id) DO UPDATE SET display_name = excluded.display_name
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('creator_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_mark_creator_paid(p_earning_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;
  UPDATE public.creator_earnings SET status = 'paid', paid_at = now() WHERE id = p_earning_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gross numeric;
  v_costs numeric;
  v_net numeric;
  v_creator numeric;
  v_users numeric;
  v_platform numeric;
  v_cp_funded bigint;
  v_cp_spent bigint;
  v_cp_remaining bigint;
  v_creators_pending numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Réservé à l’administration';
  END IF;

  SELECT coalesce(sum(gross_amount), 0) INTO v_gross FROM public.revenue_events;
  SELECT coalesce(sum(amount), 0) INTO v_costs FROM public.revenue_costs;
  SELECT coalesce(sum(net_amount), 0), coalesce(sum(creator_share), 0), coalesce(sum(user_share), 0), coalesce(sum(platform_share), 0)
    INTO v_net, v_creator, v_users, v_platform
    FROM public.revenue_allocations WHERE eligible = true;
  SELECT coalesce(funded_cp, 0), coalesce(spent_cp, 0) INTO v_cp_funded, v_cp_spent
    FROM public.cp_budget WHERE bucket = 'user_rewards';
  v_cp_remaining := greatest(v_cp_funded - v_cp_spent, 0);
  SELECT coalesce(sum(amount), 0) INTO v_creators_pending FROM public.creator_earnings WHERE status = 'pending';

  RETURN jsonb_build_object(
    'gross', v_gross,
    'costs', v_costs,
    'net', v_net,
    'creator_share', v_creator,
    'user_share', v_users,
    'platform_share', v_platform,
    'creator_pending', v_creators_pending,
    'cp_funded', v_cp_funded,
    'cp_spent', v_cp_spent,
    'cp_remaining', v_cp_remaining,
    'events', (SELECT count(*) FROM public.revenue_events),
    'allocated_events', (SELECT count(*) FROM public.revenue_allocations WHERE eligible = true)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_list_events(p_limit integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'source', e.source,
    'provider', e.provider,
    'reference', e.reference,
    'description', e.description,
    'gross_amount', e.gross_amount,
    'currency', e.currency,
    'occurred_on', e.occurred_on,
    'created_at', e.created_at,
    'costs', coalesce((SELECT sum(amount) FROM public.revenue_costs c WHERE c.event_id = e.id), 0),
    'net_amount', a.net_amount,
    'creator_share', a.creator_share,
    'user_share', a.user_share,
    'platform_share', a.platform_share,
    'cp_budget_added', a.cp_budget_added,
    'creator_id', a.creator_id
  ) ORDER BY e.occurred_on DESC, e.created_at DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM public.revenue_events ORDER BY occurred_on DESC, created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 30), 200))
  ) e
  LEFT JOIN public.revenue_allocations a ON a.event_id = e.id;
$$;

CREATE OR REPLACE FUNCTION public.finance_list_costs(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'event_id', event_id, 'kind', kind, 'amount', amount,
    'notes', notes, 'incurred_on', incurred_on, 'created_at', created_at
  ) ORDER BY incurred_on DESC, created_at DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM public.revenue_costs ORDER BY incurred_on DESC, created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 50), 200))
  ) c;
$$;

CREATE OR REPLACE FUNCTION public.finance_list_creators()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'user_id', c.user_id,
    'display_name', c.display_name,
    'status', c.status,
    'share_bps', c.share_bps,
    'username', coalesce(p.username, 'Joueur'),
    'pending', coalesce((SELECT sum(amount) FROM public.creator_earnings e WHERE e.creator_id = c.id AND e.status = 'pending'), 0),
    'paid', coalesce((SELECT sum(amount) FROM public.creator_earnings e WHERE e.creator_id = c.id AND e.status = 'paid'), 0)
  ) ORDER BY c.created_at DESC), '[]'::jsonb)
  FROM public.creator_accounts c
  LEFT JOIN public.profiles p ON p.id = c.user_id;
$$;

CREATE OR REPLACE FUNCTION public.finance_creator_earnings()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'amount', e.amount, 'status', e.status, 'created_at', e.created_at,
    'paid_at', e.paid_at, 'event_reference', r.reference, 'event_date', r.occurred_on
  ) ORDER BY e.created_at DESC), '[]'::jsonb)
  FROM public.creator_earnings e
  JOIN public.creator_accounts c ON c.id = e.creator_id
  LEFT JOIN public.revenue_events r ON r.id = e.event_id
  WHERE c.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- 7. Droits
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.ad_get_consent() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ad_set_consent(boolean, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ad_start_session(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ad_mark_return(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ad_session_history(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ad_postback_reward(text, text, text, numeric, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sponsor_claim_mission(uuid, smallint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_record_revenue(text, numeric, text, text, text, date, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_add_cost(uuid, text, numeric, text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_set_event_creator(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_create_creator(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_mark_creator_paid(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_summary() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_list_events(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_list_costs(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_list_creators() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_creator_earnings() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._finance_recompute(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.ad_get_consent() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ad_set_consent(boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ad_start_session(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ad_mark_return(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ad_session_history(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ad_postback_reward(text, text, text, numeric, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.sponsor_claim_mission(uuid, smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_record_revenue(text, numeric, text, text, text, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_add_cost(uuid, text, numeric, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_set_event_creator(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_create_creator(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_mark_creator_paid(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_list_events(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_list_costs(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_list_creators() TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_creator_earnings() TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Mission sponsorisée de démonstration (contenu éditorial, pas de fausse marque)
-- ---------------------------------------------------------------------------
INSERT INTO public.sponsor_missions (title, sponsor, body, question, options, correct_index, reward_cp, daily_limit, active)
SELECT
  'Le réflexe du joueur responsable',
  'ChifPam',
  'Une pause de 5 minutes toutes les heures améliore la concentration et réduit la fatigue visuelle. ChifPam encourage le jeu maîtrisé : fixez une limite avant de commencer.',
  'Quelle bonne pratique ChifPam recommande-t-il avant une session ?',
  '["Fixer une limite de temps et de CP","Jouer sans limite","Emprunter pour rejouer","Cacher ses pertes"]',
  0, 2, 1, true
WHERE NOT EXISTS (SELECT 1 FROM public.sponsor_missions WHERE title = 'Le réflexe du joueur responsable');

COMMIT;
