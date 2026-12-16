-- ChifPam Next — socle économique et durcissement des soldes
-- Date: 2026-12-30
--
-- Objectifs :
--   1. Journaliser chaque mouvement de CP (cp_ledger) avec idempotence.
--   2. Séparer le budget de récompenses (alimenté par les revenus réels) du solde joueur.
--   3. Empêcher un client de modifier directement jetons_cp / balance / role / VIP.
--   4. Remplacer jouer_partie_cp (gain arbitraire côté client) par un ticket serveur plafonné.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Colonnes de profil publiques (le profil les édite déjà côté client)
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS public_profile boolean NOT NULL DEFAULT true;

-- ---------------------------------------------------------------------------
-- 2. Grand livre CP
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cp_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  delta_cp bigint NOT NULL CHECK (delta_cp <> 0),
  balance_after bigint NOT NULL,
  source text NOT NULL,
  reference text,
  budget_bucket text,
  idempotency_key text UNIQUE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cp_ledger_user_created ON public.cp_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cp_ledger_source ON public.cp_ledger(source, created_at DESC);

ALTER TABLE public.cp_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cp_ledger_select_own ON public.cp_ledger;
CREATE POLICY cp_ledger_select_own ON public.cp_ledger
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS cp_ledger_select_admin ON public.cp_ledger;
CREATE POLICY cp_ledger_select_admin ON public.cp_ledger
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. Budget de récompenses (en CP) alimenté par la part utilisateurs des revenus
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cp_budget (
  bucket text PRIMARY KEY,
  funded_cp bigint NOT NULL DEFAULT 0 CHECK (funded_cp >= 0),
  spent_cp bigint NOT NULL DEFAULT 0 CHECK (spent_cp >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.cp_budget (bucket) VALUES ('user_rewards'), ('creator'), ('platform')
ON CONFLICT (bucket) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.cp_budget_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket text NOT NULL REFERENCES public.cp_budget(bucket),
  delta_cp bigint NOT NULL,
  reason text NOT NULL,
  reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cp_budget_events_bucket ON public.cp_budget_events(bucket, created_at DESC);

ALTER TABLE public.cp_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_budget_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cp_budget_admin_read ON public.cp_budget;
CREATE POLICY cp_budget_admin_read ON public.cp_budget
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS cp_budget_events_admin_read ON public.cp_budget_events;
CREATE POLICY cp_budget_events_admin_read ON public.cp_budget_events
  FOR SELECT TO authenticated USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. Garde-fous sur les colonnes sensibles de profiles
--    current_user vaut « authenticated » sur un PATCH PostgREST et « postgres »
--    dans une fonction SECURITY DEFINER : les RPC internes restent autorisées.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chifpam_guard_profile_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.jetons_cp IS DISTINCT FROM OLD.jetons_cp
       OR NEW.balance IS DISTINCT FROM OLD.balance
       OR NEW.locked_balance IS DISTINCT FROM OLD.locked_balance
       OR NEW.diamonds IS DISTINCT FROM OLD.diamonds
       OR NEW.xp IS DISTINCT FROM OLD.xp
       OR NEW.level IS DISTINCT FROM OLD.level
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_banned IS DISTINCT FROM OLD.is_banned
       OR NEW.ban_reason IS DISTINCT FROM OLD.ban_reason
       OR NEW.vip_status IS DISTINCT FROM OLD.vip_status
       OR NEW.vip_expiry IS DISTINCT FROM OLD.vip_expiry
       OR NEW.is_star_subscriber IS DISTINCT FROM OLD.is_star_subscriber
       OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
       OR NEW.referral_code IS DISTINCT FROM OLD.referral_code
       OR NEW.referred_by IS DISTINCT FROM OLD.referred_by
       OR NEW.login_streak IS DISTINCT FROM OLD.login_streak
       OR NEW.last_login_date IS DISTINCT FROM OLD.last_login_date
       OR NEW.last_reward_claim IS DISTINCT FROM OLD.last_reward_claim
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.phone IS DISTINCT FROM OLD.phone
    THEN
      RAISE EXCEPTION 'Modification directe interdite : utilisez les actions ChifPam.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chifpam_guard_profile_columns ON public.profiles;
CREATE TRIGGER trg_chifpam_guard_profile_columns
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.chifpam_guard_profile_columns();

-- ---------------------------------------------------------------------------
-- 5. Crédit / débit internes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cp_credit(
  p_user_id uuid,
  p_amount bigint,
  p_source text,
  p_reference text DEFAULT NULL,
  p_idempotency text DEFAULT NULL,
  p_budget_bucket text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance bigint;
  v_available bigint;
  v_ledger_id bigint;
BEGIN
  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Montant CP invalide';
  END IF;

  IF p_idempotency IS NOT NULL THEN
    SELECT id INTO v_ledger_id FROM public.cp_ledger WHERE idempotency_key = p_idempotency;
    IF FOUND THEN
      SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = p_user_id;
      RETURN jsonb_build_object('credited', false, 'duplicate', true, 'balance', v_balance);
    END IF;
  END IF;

  IF p_budget_bucket IS NOT NULL THEN
    SELECT funded_cp - spent_cp INTO v_available
    FROM public.cp_budget WHERE bucket = p_budget_bucket FOR UPDATE;
    IF v_available IS NULL THEN
      RAISE EXCEPTION 'Budget inconnu: %', p_budget_bucket;
    END IF;
    IF v_available < p_amount THEN
      RAISE EXCEPTION 'Budget de récompenses insuffisant (% CP disponibles)', v_available;
    END IF;
    UPDATE public.cp_budget
      SET spent_cp = spent_cp + p_amount, updated_at = now()
      WHERE bucket = p_budget_bucket;
    INSERT INTO public.cp_budget_events (bucket, delta_cp, reason, reference)
    VALUES (p_budget_bucket, -p_amount, coalesce(p_source, 'reward'), p_reference);
  END IF;

  UPDATE public.profiles
    SET jetons_cp = coalesce(jetons_cp, 0) + p_amount
    WHERE id = p_user_id
    RETURNING jetons_cp INTO v_balance;

  IF v_balance IS NULL THEN
    RAISE EXCEPTION 'Profil introuvable';
  END IF;

  INSERT INTO public.cp_ledger (user_id, delta_cp, balance_after, source, reference, budget_bucket, idempotency_key, metadata)
  VALUES (p_user_id, p_amount, v_balance, coalesce(p_source, 'credit'), p_reference, p_budget_bucket, p_idempotency, coalesce(p_metadata, '{}'::jsonb));

  RETURN jsonb_build_object('credited', true, 'amount', p_amount, 'balance', v_balance);
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_debit(
  p_user_id uuid,
  p_amount bigint,
  p_source text,
  p_reference text DEFAULT NULL,
  p_idempotency text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance bigint;
  v_ledger_id bigint;
BEGIN
  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount < 0 THEN
    RAISE EXCEPTION 'Montant CP invalide';
  END IF;
  IF p_amount = 0 THEN
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = p_user_id;
    RETURN jsonb_build_object('debited', true, 'amount', 0, 'balance', coalesce(v_balance, 0));
  END IF;

  IF p_idempotency IS NOT NULL THEN
    SELECT id INTO v_ledger_id FROM public.cp_ledger WHERE idempotency_key = p_idempotency;
    IF FOUND THEN
      SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = p_user_id;
      RETURN jsonb_build_object('debited', false, 'duplicate', true, 'balance', v_balance);
    END IF;
  END IF;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF v_balance IS NULL THEN
    RAISE EXCEPTION 'Profil introuvable';
  END IF;
  IF v_balance < p_amount THEN
    RAISE EXCEPTION 'Solde CP insuffisant (% CP disponibles)', v_balance
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.profiles SET jetons_cp = jetons_cp - p_amount WHERE id = p_user_id
  RETURNING jetons_cp INTO v_balance;

  INSERT INTO public.cp_ledger (user_id, delta_cp, balance_after, source, reference, idempotency_key, metadata)
  VALUES (p_user_id, -p_amount, v_balance, coalesce(p_source, 'debit'), p_reference, p_idempotency, coalesce(p_metadata, '{}'::jsonb));

  RETURN jsonb_build_object('debited', true, 'amount', p_amount, 'balance', v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.cp_credit(uuid, bigint, text, text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cp_debit(uuid, bigint, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cp_credit(uuid, bigint, text, text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.cp_debit(uuid, bigint, text, text, text, jsonb) TO service_role;

-- ---------------------------------------------------------------------------
-- 6. Tickets de partie solo : la mise est débitée par le serveur, le gain est plafonné
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cp_game_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  game text NOT NULL,
  stake_cp bigint NOT NULL CHECK (stake_cp >= 0),
  max_payout_cp bigint NOT NULL CHECK (max_payout_cp >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled', 'expired')),
  client_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '2 hours'),
  settled_at timestamptz,
  payout_cp bigint
);

CREATE INDEX IF NOT EXISTS idx_cp_game_tickets_user ON public.cp_game_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cp_game_tickets_open ON public.cp_game_tickets(status, expires_at);

ALTER TABLE public.cp_game_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cp_game_tickets_select_own ON public.cp_game_tickets;
CREATE POLICY cp_game_tickets_select_own ON public.cp_game_tickets
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.cp_game_start(
  p_game text,
  p_stake_cp bigint,
  p_max_multiplier numeric DEFAULT 2,
  p_client_ref text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stake bigint := greatest(coalesce(p_stake_cp, 0), 0);
  v_mult numeric := least(greatest(coalesce(p_max_multiplier, 2), 1), 10);
  v_recent integer;
  v_open integer;
  v_max bigint;
  v_ticket uuid;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_game IS NULL OR length(trim(p_game)) = 0 THEN
    RAISE EXCEPTION 'Jeu invalide';
  END IF;
  IF v_stake > 5000 THEN
    RAISE EXCEPTION 'Mise maximale dépassée (5000 CP)';
  END IF;

  SELECT count(*) INTO v_recent FROM public.cp_game_tickets
   WHERE user_id = v_uid AND created_at > now() - interval '10 minutes';
  IF v_recent >= 30 THEN
    RAISE EXCEPTION 'Trop de parties lancées. Réessayez dans quelques minutes.';
  END IF;

  SELECT count(*) INTO v_open FROM public.cp_game_tickets
   WHERE user_id = v_uid AND status = 'open';
  IF v_open >= 5 THEN
    RAISE EXCEPTION 'Trop de parties en cours. Terminez-les avant d’en lancer une autre.';
  END IF;

  v_max := floor(v_stake * v_mult)::bigint;
  IF v_stake = 0 THEN
    v_max := least(5, v_max);
  END IF;

  PERFORM public.cp_debit(v_uid, v_stake, 'game_stake', p_game, NULL,
                          jsonb_build_object('game', p_game, 'client_ref', p_client_ref));

  INSERT INTO public.cp_game_tickets (user_id, game, stake_cp, max_payout_cp, client_ref)
  VALUES (v_uid, p_game, v_stake, v_max, p_client_ref)
  RETURNING id INTO v_ticket;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object('ticket_id', v_ticket, 'stake_cp', v_stake, 'max_payout_cp', v_max, 'balance', v_balance);
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_game_settle(
  p_ticket_id uuid,
  p_gain_cp bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ticket public.cp_game_tickets%ROWTYPE;
  v_gain bigint;
  v_profit bigint;
  v_available bigint;
  v_credited bigint := 0;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT * INTO v_ticket FROM public.cp_game_tickets
   WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket introuvable';
  END IF;
  IF v_ticket.user_id <> v_uid THEN
    RAISE EXCEPTION 'Ticket non autorisé';
  END IF;
  IF v_ticket.status <> 'open' THEN
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object('settled', false, 'duplicate', true, 'payout_cp', v_ticket.payout_cp, 'balance', v_balance);
  END IF;
  IF v_ticket.expires_at < now() THEN
    UPDATE public.cp_game_tickets SET status = 'expired', settled_at = now() WHERE id = p_ticket_id;
    RAISE EXCEPTION 'Ticket expiré';
  END IF;

  v_gain := least(greatest(coalesce(p_gain_cp, 0), 0), v_ticket.max_payout_cp);

  IF v_gain <= v_ticket.stake_cp THEN
    IF v_gain > 0 THEN
      PERFORM public.cp_credit(v_uid, v_gain, 'game_return', v_ticket.game,
                               'game:' || p_ticket_id || ':return');
      v_credited := v_gain;
    END IF;
  ELSE
    PERFORM public.cp_credit(v_uid, v_ticket.stake_cp, 'game_return', v_ticket.game,
                             'game:' || p_ticket_id || ':return');
    v_credited := v_ticket.stake_cp;

    v_profit := v_gain - v_ticket.stake_cp;
    SELECT funded_cp - spent_cp INTO v_available
      FROM public.cp_budget WHERE bucket = 'user_rewards' FOR UPDATE;
    v_profit := least(v_profit, greatest(coalesce(v_available, 0), 0));

    IF v_profit > 0 THEN
      PERFORM public.cp_credit(v_uid, v_profit, 'game_profit', v_ticket.game,
                               'game:' || p_ticket_id || ':profit', 'user_rewards');
      v_credited := v_credited + v_profit;
    END IF;
  END IF;

  UPDATE public.cp_game_tickets
     SET status = 'settled', settled_at = now(), payout_cp = v_credited
   WHERE id = p_ticket_id;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object('settled', true, 'payout_cp', v_credited, 'balance', v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.cp_game_start(text, bigint, numeric, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cp_game_settle(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cp_game_start(text, bigint, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_game_settle(uuid, bigint) TO authenticated;

-- L'ancienne RPC acceptait un gain arbitraire envoyé par le navigateur.
REVOKE ALL ON FUNCTION public.jouer_partie_cp(uuid, bigint, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.jouer_partie_cp(uuid, bigint, bigint, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.jouer_partie_cp(uuid, bigint, bigint, text) TO service_role;

-- Même correction pour le bonus publicitaire historique.
REVOKE ALL ON FUNCTION public.grant_rewarded_ad_bonus(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.grant_rewarded_ad_bonus(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.grant_rewarded_ad_bonus(uuid, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Notifications : lien optionnel
-- ---------------------------------------------------------------------------
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS link text;

CREATE OR REPLACE FUNCTION public.chifpam_notify(
  p_user_id uuid,
  p_title text,
  p_content text,
  p_type text DEFAULT 'info',
  p_link text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, title, content, type, link)
  VALUES (p_user_id, left(coalesce(p_title, 'ChifPam'), 120), left(coalesce(p_content, ''), 500), coalesce(p_type, 'info'), p_link);
END;
$$;

REVOKE ALL ON FUNCTION public.chifpam_notify(uuid, text, text, text, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 8. Relations d'amitié
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair_unique
  ON public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS friendships_select_own ON public.friendships;
CREATE POLICY friendships_select_own ON public.friendships
  FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid());

CREATE OR REPLACE FUNCTION public.friend_request(p_target uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.friendships%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR p_target IS NULL OR p_target = v_uid THEN
    RAISE EXCEPTION 'Demande invalide';
  END IF;
  SELECT * INTO v_existing FROM public.friendships
   WHERE least(requester_id, addressee_id) = least(v_uid, p_target)
     AND greatest(requester_id, addressee_id) = greatest(v_uid, p_target);
  IF FOUND THEN
    IF v_existing.status = 'pending' AND v_existing.addressee_id = v_uid THEN
      UPDATE public.friendships SET status = 'accepted', updated_at = now() WHERE id = v_existing.id;
      PERFORM public.chifpam_notify(p_target, 'Invitation acceptée', 'Vous êtes maintenant amis sur ChifPam.', 'success', '/client/profile');
      RETURN jsonb_build_object('status', 'accepted');
    END IF;
    RETURN jsonb_build_object('status', v_existing.status);
  END IF;
  INSERT INTO public.friendships (requester_id, addressee_id) VALUES (v_uid, p_target);
  PERFORM public.chifpam_notify(p_target, 'Nouvelle invitation', 'Un joueur souhaite vous ajouter en ami.', 'info', '/client/profile');
  RETURN jsonb_build_object('status', 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.friend_respond(p_friendship_id uuid, p_accept boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.friendships%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.friendships WHERE id = p_friendship_id FOR UPDATE;
  IF NOT FOUND OR v_row.addressee_id <> v_uid THEN
    RAISE EXCEPTION 'Invitation introuvable';
  END IF;
  UPDATE public.friendships
     SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END, updated_at = now()
   WHERE id = p_friendship_id;
  IF p_accept THEN
    PERFORM public.chifpam_notify(v_row.requester_id, 'Invitation acceptée', 'Vous êtes maintenant amis sur ChifPam.', 'success', '/client/profile');
  END IF;
  RETURN jsonb_build_object('status', CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END);
END;
$$;

REVOKE ALL ON FUNCTION public.friend_request(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.friend_respond(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.friend_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.friend_respond(uuid, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Paramètres de récompense
-- ---------------------------------------------------------------------------
INSERT INTO public.config_economie (cle, valeur)
VALUES ('cp_par_usd_recompense', 250)
ON CONFLICT (cle) DO NOTHING;

INSERT INTO public.config_economie (cle, valeur)
VALUES ('arena_stake_max', 500)
ON CONFLICT (cle) DO NOTHING;

COMMIT;
