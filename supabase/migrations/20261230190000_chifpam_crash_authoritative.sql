-- ChifPam Next — Crash serveur-authoritatif + verrouillage des écritures client
-- Date: 2026-12-30
--
-- Le client ne reçoit plus le point de crash. Il ne peut plus choisir son
-- multiplicateur : le serveur calcule le temps écoulé et décide du gain.
-- Les tables de jeu et de finances ne s'écrivent plus directement depuis le
-- navigateur ; seules les RPC SECURITY DEFINER le font.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. crash_games : statuts cohérents et horodatage serveur
-- ---------------------------------------------------------------------------
ALTER TABLE public.crash_games DROP CONSTRAINT IF EXISTS crash_games_status_check;
ALTER TABLE public.crash_games
  ADD CONSTRAINT crash_games_status_check
  CHECK (status IN ('running', 'collected', 'crashed', 'playing', 'won', 'lost'));

ALTER TABLE public.crash_games ADD COLUMN IF NOT EXISTS started_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.crash_games ADD COLUMN IF NOT EXISTS ended_at timestamptz;
ALTER TABLE public.crash_games ADD COLUMN IF NOT EXISTS settled_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_crash_games_user_created
  ON public.crash_games(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crash_games_running
  ON public.crash_games(user_id, status)
  WHERE status = 'running';

-- Le navigateur ne doit plus pouvoir fabriquer ou modifier une partie.
DROP POLICY IF EXISTS "Client_Insert_Own" ON public.crash_games;
DROP POLICY IF EXISTS "public_user_insert_own" ON public.crash_games;
DROP POLICY IF EXISTS "public_user_update_own" ON public.crash_games;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.crash_games;
DROP POLICY IF EXISTS "public_user_select_own" ON public.crash_games;
DROP POLICY IF EXISTS "Client_Select_Own" ON public.crash_games;
DROP POLICY IF EXISTS "Les utilisateurs voient leurs propres parties" ON public.crash_games;

CREATE POLICY crash_games_select_own ON public.crash_games
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE INSERT, UPDATE, DELETE ON public.crash_games FROM authenticated, anon;

-- ---------------------------------------------------------------------------
-- 2. Démarrer une partie : le point de crash reste côté serveur
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chifpam_crash_start(p_bet numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bet bigint := floor(coalesce(p_bet, 0));
  v_balance bigint;
  v_random float;
  v_crash numeric(10,2);
  v_id uuid := gen_random_uuid();
  v_started timestamptz := clock_timestamp();
  v_running integer;
  v_recent integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF v_bet < 10 OR v_bet > 5000 THEN
    RAISE EXCEPTION 'Mise invalide (10 à 5000 CP)';
  END IF;

  SELECT count(*) INTO v_running
    FROM public.crash_games
   WHERE user_id = v_uid AND status = 'running';
  IF v_running >= 1 THEN
    RAISE EXCEPTION 'Une partie est déjà en cours.';
  END IF;

  SELECT count(*) INTO v_recent
    FROM public.crash_games
   WHERE user_id = v_uid AND created_at > now() - interval '10 minutes';
  IF v_recent >= 60 THEN
    RAISE EXCEPTION 'Trop de parties lancées. Réessayez dans quelques minutes.';
  END IF;

  PERFORM public.cp_debit(v_uid, v_bet, 'crash_stake', v_id::text,
                          'crash:' || v_id || ':stake',
                          jsonb_build_object('game', 'crash'));

  v_random := random();
  IF v_random < 0.05 THEN
    v_crash := 1.00;
  ELSE
    v_crash := least(100.00, floor((0.95 / (1.0 - v_random)) * 100) / 100.0);
    IF v_crash < 1.00 THEN
      v_crash := 1.00;
    END IF;
  END IF;

  INSERT INTO public.crash_games (id, user_id, bet_amount, crash_point, status, started_at)
  VALUES (v_id, v_uid, v_bet, v_crash, 'running', v_started);

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'game_id', v_id,
    'balance', v_balance,
    'started_at', v_started
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. État de la partie : le serveur seul décide du crash
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chifpam_crash_status(p_game_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.crash_games%ROWTYPE;
  v_elapsed numeric;
  v_mult numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT * INTO v_game FROM public.crash_games
   WHERE id = p_game_id AND user_id = v_uid
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partie introuvable';
  END IF;

  IF v_game.status <> 'running' THEN
    RETURN jsonb_build_object(
      'status', v_game.status,
      'crashed', v_game.status = 'crashed',
      'collected', v_game.status = 'collected',
      'multiplier', coalesce(v_game.multiplier_collected, 0),
      'crash_point', v_game.crash_point,
      'payout', coalesce(v_game.win_amount, 0)
    );
  END IF;

  v_elapsed := greatest(extract(epoch FROM (clock_timestamp() - v_game.started_at)), 0);
  v_mult := greatest(1.0, round((1.0 + power(v_elapsed / 2.0, 2.2))::numeric, 2));

  IF v_mult >= v_game.crash_point THEN
    UPDATE public.crash_games
       SET status = 'crashed', ended_at = clock_timestamp()
     WHERE id = p_game_id;
    RETURN jsonb_build_object(
      'status', 'crashed',
      'crashed', true,
      'collected', false,
      'multiplier', v_game.crash_point,
      'crash_point', v_game.crash_point,
      'payout', 0
    );
  END IF;

  RETURN jsonb_build_object(
    'status', 'running',
    'crashed', false,
    'collected', false,
    'multiplier', v_mult
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Encaisser : multiplicateur recalculé côté serveur, argument client ignoré
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chifpam_crash_cashout(
  p_game_id uuid,
  p_multiplier numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.crash_games%ROWTYPE;
  v_elapsed numeric;
  v_mult numeric;
  v_stake bigint;
  v_payout bigint;
  v_profit bigint;
  v_available bigint;
  v_credited bigint := 0;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT * INTO v_game FROM public.crash_games
   WHERE id = p_game_id AND user_id = v_uid
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Partie introuvable.');
  END IF;

  IF v_game.status = 'collected' THEN
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object(
      'success', true,
      'duplicate', true,
      'payout', coalesce(v_game.win_amount, 0),
      'multiplier', coalesce(v_game.multiplier_collected, 0),
      'balance', v_balance
    );
  END IF;

  IF v_game.status = 'crashed' THEN
    RETURN jsonb_build_object(
      'success', false,
      'crashed', true,
      'crash_point', v_game.crash_point,
      'message', 'Le vol a crashé avant l’encaissement.'
    );
  END IF;

  v_elapsed := greatest(extract(epoch FROM (clock_timestamp() - v_game.started_at)), 0);
  v_mult := greatest(1.0, round((1.0 + power(v_elapsed / 2.0, 2.2))::numeric, 2));

  IF v_mult >= v_game.crash_point THEN
    UPDATE public.crash_games
       SET status = 'crashed', ended_at = clock_timestamp()
     WHERE id = p_game_id;
    RETURN jsonb_build_object(
      'success', false,
      'crashed', true,
      'crash_point', v_game.crash_point,
      'message', 'Le vol a crashé avant l’encaissement.'
    );
  END IF;

  v_stake := floor(v_game.bet_amount)::bigint;
  v_payout := floor(v_stake * v_mult)::bigint;
  v_profit := greatest(v_payout - v_stake, 0);

  -- La mise est rendue sur le solde du joueur ; seul le bénéfice vient du
  -- budget de récompenses alimenté par les revenus réels.
  PERFORM public.cp_credit(v_uid, v_stake, 'crash_return', p_game_id::text,
                           'crash:' || p_game_id || ':return');
  v_credited := v_stake;

  IF v_profit > 0 THEN
    SELECT funded_cp - spent_cp INTO v_available
      FROM public.cp_budget WHERE bucket = 'user_rewards' FOR UPDATE;
    v_profit := least(v_profit, greatest(coalesce(v_available, 0), 0));

    IF v_profit > 0 THEN
      PERFORM public.cp_credit(v_uid, v_profit, 'crash_profit', p_game_id::text,
                               'crash:' || p_game_id || ':profit', 'user_rewards');
      v_credited := v_credited + v_profit;
    END IF;
  END IF;

  UPDATE public.crash_games
     SET status = 'collected',
         multiplier_collected = v_mult,
         win_amount = v_credited,
         ended_at = clock_timestamp(),
         settled_at = clock_timestamp()
   WHERE id = p_game_id;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'success', true,
    'payout', v_credited,
    'multiplier', v_mult,
    'balance', v_balance
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Historique public des crashs (aucune identité exposée)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chifpam_crash_history(p_limit integer DEFAULT 8)
RETURNS TABLE(crash_point numeric, created_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT g.crash_point::numeric, g.created_at
    FROM public.crash_games g
   WHERE g.status IN ('crashed', 'collected')
   ORDER BY g.created_at DESC
   LIMIT least(greatest(coalesce(p_limit, 8), 1), 20);
$$;

REVOKE ALL ON FUNCTION public.chifpam_crash_start(numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.chifpam_crash_status(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.chifpam_crash_cashout(uuid, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.chifpam_crash_history(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chifpam_crash_start(numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chifpam_crash_status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chifpam_crash_cashout(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chifpam_crash_history(integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Finances : plus d'écriture directe depuis le navigateur
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Insert transactions" ON public.transactions;
DROP POLICY IF EXISTS "public_user_insert_own" ON public.transactions;
DROP POLICY IF EXISTS "public_user_update_own" ON public.transactions;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.transactions;
REVOKE INSERT, UPDATE, DELETE ON public.transactions FROM authenticated, anon;

DROP POLICY IF EXISTS "jetons_transactions_insert_own" ON public.jetons_transactions;
DROP POLICY IF EXISTS "jetons_transactions_update_own" ON public.jetons_transactions;
DROP POLICY IF EXISTS "jetons_transactions_delete_own" ON public.jetons_transactions;
DROP POLICY IF EXISTS "public_user_insert_own" ON public.jetons_transactions;
DROP POLICY IF EXISTS "public_user_update_own" ON public.jetons_transactions;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.jetons_transactions;
REVOKE INSERT, UPDATE, DELETE ON public.jetons_transactions FROM authenticated, anon;

DROP POLICY IF EXISTS "Utilisateurs peuvent miser" ON public.mises;
DROP POLICY IF EXISTS "public_user_insert_own" ON public.mises;
DROP POLICY IF EXISTS "public_user_update_own" ON public.mises;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.mises;
REVOKE INSERT, UPDATE, DELETE ON public.mises FROM authenticated, anon;

DROP POLICY IF EXISTS "Admin manage own bankroll" ON public.bankrolls;
DROP POLICY IF EXISTS "public_user_insert_own" ON public.bankrolls;
DROP POLICY IF EXISTS "public_user_update_own" ON public.bankrolls;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.bankrolls;
REVOKE INSERT, UPDATE, DELETE ON public.bankrolls FROM authenticated, anon;

DROP POLICY IF EXISTS "Admin manage own transactions" ON public.bankroll_transactions;
DROP POLICY IF EXISTS "public_user_insert_own" ON public.bankroll_transactions;
DROP POLICY IF EXISTS "public_user_update_own" ON public.bankroll_transactions;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.bankroll_transactions;
REVOKE INSERT, UPDATE, DELETE ON public.bankroll_transactions FROM authenticated, anon;

DROP POLICY IF EXISTS "ad_reward_claims_insert_own" ON public.ad_reward_claims;
DROP POLICY IF EXISTS "ad_reward_claims_update_own" ON public.ad_reward_claims;
DROP POLICY IF EXISTS "public_user_insert_own" ON public.ad_reward_claims;
DROP POLICY IF EXISTS "public_user_update_own" ON public.ad_reward_claims;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.ad_reward_claims;
REVOKE INSERT, UPDATE, DELETE ON public.ad_reward_claims FROM authenticated, anon;

-- Les tickets de pari peuvent encore être créés par la route serveur, mais
-- plus modifiés ni supprimés par le navigateur.
DROP POLICY IF EXISTS "Admin insert own tickets" ON public.bets_tickets;
DROP POLICY IF EXISTS "Admin update own tickets" ON public.bets_tickets;
DROP POLICY IF EXISTS "public_user_update_own" ON public.bets_tickets;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.bets_tickets;
REVOKE UPDATE, DELETE ON public.bets_tickets FROM authenticated, anon;

DROP POLICY IF EXISTS "Admin insert own selections" ON public.bet_selections;
DROP POLICY IF EXISTS "public_user_update_own" ON public.bet_selections;
DROP POLICY IF EXISTS "public_user_delete_own" ON public.bet_selections;
REVOKE UPDATE, DELETE ON public.bet_selections FROM authenticated, anon;

COMMIT;
