-- ChifPam Next — fermeture des RPC héritées qui acceptaient un montant client
-- Date: 2026-12-30
--
-- increment_balance permettait à n'importe quel compte de créditer son solde.
-- Les fonctions de gain « claim_* » acceptaient un multiplicateur calculé par
-- le navigateur. Elles sont révoquées et remplacées par des tickets serveur.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Coupons : une seule utilisation par compte
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS coupon_redemptions_user_coupon_unique
  ON public.coupon_redemptions (user_id, coupon_id);

CREATE OR REPLACE FUNCTION public.redeem_coupon(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_coupon public.coupons%ROWTYPE;
  v_balance numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_code IS NULL OR length(trim(p_code)) = 0 THEN
    RAISE EXCEPTION 'Code invalide';
  END IF;

  SELECT * INTO v_coupon FROM public.coupons
   WHERE upper(code) = upper(trim(p_code)) AND is_active = true
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Code invalide ou expiré';
  END IF;

  INSERT INTO public.coupon_redemptions (user_id, coupon_id)
  VALUES (v_uid, v_coupon.id)
  ON CONFLICT (user_id, coupon_id) DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vous avez déjà utilisé ce coupon';
  END IF;

  UPDATE public.profiles SET balance = coalesce(balance, 0) + v_coupon.amount
   WHERE id = v_uid
   RETURNING balance INTO v_balance;

  RETURN jsonb_build_object('success', true, 'amount', v_coupon.amount, 'balance', v_balance);
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Loterie : débit et mise dans la même transaction serveur
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_lottery_bet(
  p_tirage_id uuid,
  p_number text,
  p_amount numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tirage public.tirages%ROWTYPE;
  v_balance numeric;
  v_mise public.mises%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> floor(p_amount) THEN
    RAISE EXCEPTION 'Montant invalide';
  END IF;
  IF p_number IS NULL OR length(trim(p_number)) = 0 THEN
    RAISE EXCEPTION 'Numéro invalide';
  END IF;

  SELECT * INTO v_tirage FROM public.tirages
   WHERE id = p_tirage_id AND status = 'ouvert'
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aucun tirage ouvert';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.mises
     WHERE user_id = v_uid AND tirage_id = p_tirage_id AND chiffre_choisi = p_number
  ) THEN
    RAISE EXCEPTION 'Vous avez déjà misé sur ce chiffre pour ce tirage';
  END IF;

  SELECT balance INTO v_balance FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF coalesce(v_balance, 0) < p_amount THEN
    RAISE EXCEPTION 'Solde insuffisant';
  END IF;

  UPDATE public.profiles SET balance = balance - p_amount WHERE id = v_uid
  RETURNING balance INTO v_balance;

  INSERT INTO public.mises (user_id, tirage_id, chiffre_choisi, montant, multiplicateur_moment, status)
  VALUES (v_uid, p_tirage_id, p_number, p_amount, v_tirage.multiplicateur, 'en_attente')
  RETURNING * INTO v_mise;

  RETURN jsonb_build_object('success', true, 'mise', to_jsonb(v_mise), 'balance', v_balance);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Crash : démarrage et encaissement liés à auth.uid(), journalisés
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chifpam_crash_start(p_bet numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bet numeric := floor(coalesce(p_bet, 0));
  v_balance bigint;
  v_random float;
  v_crash numeric(10,2);
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF v_bet < 10 OR v_bet > 5000 THEN
    RAISE EXCEPTION 'Mise invalide (10 à 5000 CP)';
  END IF;

  PERFORM public.cp_debit(v_uid, v_bet::bigint, 'crash_stake', NULL, NULL,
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

  INSERT INTO public.crash_games (user_id, bet_amount, crash_point, status)
  VALUES (v_uid, v_bet, v_crash, 'running')
  RETURNING id INTO v_id;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object('success', true, 'game_id', v_id, 'crash_point', v_crash, 'balance', v_balance);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_crash_cashout(p_game_id uuid, p_multiplier numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.crash_games%ROWTYPE;
  v_mult numeric := least(greatest(coalesce(p_multiplier, 1), 1), 100);
  v_payout bigint;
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
  IF v_game.status <> 'running' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Cette partie est déjà terminée.');
  END IF;
  IF v_mult > v_game.crash_point THEN
    UPDATE public.crash_games SET status = 'crashed' WHERE id = p_game_id;
    RETURN jsonb_build_object('success', false, 'message', 'Le jeu a déjà crashé avant ce multiplicateur.');
  END IF;

  v_payout := floor(v_game.bet_amount * v_mult)::bigint;
  PERFORM public.cp_credit(v_uid, v_payout, 'crash_payout', p_game_id::text,
                           'crash:' || p_game_id || ':payout');

  UPDATE public.crash_games
     SET status = 'collected', multiplier_collected = v_mult, win_amount = v_payout
   WHERE id = p_game_id;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object('success', true, 'payout', v_payout, 'multiplier', v_mult, 'balance', v_balance);
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Révocations
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_sig text;
  v_sigs text[] := ARRAY[
    'public.increment_balance(uuid, numeric)',
    'public.increment_balance(double precision, uuid)',
    'public.process_game_result(uuid, text, numeric, boolean)',
    'public.process_game_win(numeric, uuid, numeric)',
    'public.process_game_win(double precision, uuid, double precision)',
    'public.process_game_win_crash(numeric, numeric)',
    'public.process_game_win_crash(uuid, double precision)',
    'public.process_game_win_quiz(uuid, double precision)',
    'public.process_game_bet(numeric, text)',
    'public.process_game_bet(double precision, text)',
    'public.process_bet(numeric)',
    'public.process_bet(double precision)',
    'public.claim_glass_win(uuid, double precision)',
    'public.claim_glass_win(uuid)',
    'public.claim_mines_win(uuid, integer)',
    'public.claim_quiz_win(uuid, numeric)',
    'public.start_laser_vault(numeric)',
    'public.start_biometric_hack(numeric)',
    'public.creer_partie_crash(uuid, numeric)',
    'public.encaissez_partie_crash(uuid, uuid, numeric)',
    'public.jouer_partie_cp(uuid, bigint, bigint, text)',
    'public.grant_rewarded_ad_bonus(uuid, uuid)'
  ];
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    BEGIN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
    EXCEPTION WHEN undefined_function THEN
      NULL;
    END;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.chifpam_enter_challenge(p_challenge_id uuid)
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
  RETURN public.enter_challenge(p_challenge_id, v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.enter_challenge(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enter_challenge(uuid, uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.enter_challenge(uuid, uuid) FROM anon;
REVOKE ALL ON FUNCTION public.process_challenge_payment(uuid, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_challenge_payment(uuid, numeric) FROM authenticated;
REVOKE ALL ON FUNCTION public.process_challenge_payment(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_challenge_payment(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.enter_challenge(uuid, uuid) TO service_role;

-- Les scripts d'administration serveur gardent l'ancien crédit de solde.
GRANT EXECUTE ON FUNCTION public.increment_balance(uuid, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_balance(double precision, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.redeem_coupon(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_lottery_bet(uuid, text, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.chifpam_crash_start(numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.chifpam_crash_cashout(uuid, numeric) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.chifpam_enter_challenge(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_coupon(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_lottery_bet(uuid, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chifpam_crash_start(numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chifpam_crash_cashout(uuid, numeric) TO authenticated;

COMMIT;
