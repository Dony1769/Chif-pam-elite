-- Arcade 2.0 — Squid Glass: RPC serveur réelles (start / step / claim / fail).
-- Les anciennes fonctions appelaient profiles.balance (inexistant) et n'étaient pas déployées.
BEGIN;

ALTER TABLE public.glass_games
  ADD COLUMN IF NOT EXISTS win_amount bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_won boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS settled_at timestamptz;

CREATE OR REPLACE FUNCTION public.glass_config(p_diff text)
RETURNS TABLE(rows_count int, cols_count int, step numeric)
LANGUAGE sql IMMUTABLE
AS $$
  SELECT v.rows_count, v.cols_count, v.step FROM (VALUES
    ('facile', 6, 2, 0.20::numeric),
    ('intermediaire', 8, 3, 0.35::numeric),
    ('difficile', 10, 4, 0.60::numeric)
  ) AS v(diff, rows_count, cols_count, step)
  WHERE v.diff = p_diff;
$$;

CREATE OR REPLACE FUNCTION public.start_glass_game_secure(p_bet numeric, p_diff text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows int;
  v_cols int;
  v_path jsonb;
  v_id uuid;
  v_bet bigint;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  v_bet := floor(p_bet)::bigint;
  IF v_bet < 10 THEN RAISE EXCEPTION 'Mise minimum : 10 CP'; END IF;
  IF v_bet > 10000 THEN RAISE EXCEPTION 'Mise maximum : 10 000 CP'; END IF;

  SELECT c.rows_count, c.cols_count INTO v_rows, v_cols
    FROM public.glass_config(p_diff) c;
  IF v_rows IS NULL THEN RAISE EXCEPTION 'Difficulté inconnue'; END IF;

  SELECT jsonb_agg(floor(random() * v_cols)::int ORDER BY ord)
    INTO v_path
    FROM generate_series(1, v_rows) AS ord;

  PERFORM public.cp_debit(
    v_uid, v_bet, 'game_stake', 'glass:start:' || gen_random_uuid()::text,
    'glass:start:' || gen_random_uuid()::text
  );

  INSERT INTO public.glass_games (user_id, bet_amount, difficulty, rows_count, cols_count, path_sequence, current_path, is_active)
  VALUES (v_uid, v_bet, p_diff, v_rows, v_cols, v_path, '[]'::jsonb, true)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('success', true, 'game_id', v_id, 'rows', v_rows, 'cols', v_cols);
END;
$$;

CREATE OR REPLACE FUNCTION public.step_glass_bridge(p_game_id uuid, p_step_col integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.glass_games%ROWTYPE;
  v_step int;
  v_expected int;
  v_path jsonb;
  v_rows int;
  v_step_value numeric;
  v_payout bigint;
  v_credited bigint := 0;
  v_profit bigint;
  v_available bigint;
  v_cap bigint;
  v_today bigint;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  SELECT * INTO v_game FROM public.glass_games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND OR v_game.user_id <> v_uid THEN RAISE EXCEPTION 'Partie introuvable'; END IF;
  IF NOT v_game.is_active THEN RAISE EXCEPTION 'Partie déjà terminée'; END IF;

  v_step := coalesce(jsonb_array_length(v_game.current_path), 0);
  IF v_step >= v_game.rows_count THEN RAISE EXCEPTION 'Pont déjà traversé'; END IF;
  IF p_step_col < 0 OR p_step_col >= v_game.cols_count THEN RAISE EXCEPTION 'Tuile invalide'; END IF;

  v_expected := (v_game.path_sequence ->> v_step)::int;
  IF p_step_col <> v_expected THEN
    UPDATE public.glass_games
       SET is_active = false, is_won = false, win_amount = 0, settled_at = now()
     WHERE id = p_game_id;
    RETURN jsonb_build_object('is_correct', false, 'is_completed', false, 'win_amount', 0);
  END IF;

  v_path := coalesce(v_game.current_path, '[]'::jsonb) || to_jsonb(p_step_col);
  IF jsonb_array_length(v_path) < v_game.rows_count THEN
    UPDATE public.glass_games SET current_path = v_path WHERE id = p_game_id;
    RETURN jsonb_build_object('is_correct', true, 'is_completed', false, 'next_row', jsonb_array_length(v_path));
  END IF;

  SELECT c.step INTO v_step_value FROM public.glass_config(v_game.difficulty) c;
  v_step_value := coalesce(v_step_value, 0.2);
  v_payout := floor(v_game.bet_amount * (1 + v_game.rows_count * v_step_value))::bigint;

  IF v_payout <= v_game.bet_amount THEN
    IF v_payout > 0 THEN
      PERFORM public.cp_credit(v_uid, v_payout, 'game_return', 'glass:' || p_game_id || ':return', 'glass:' || p_game_id || ':return');
      v_credited := v_payout;
    END IF;
  ELSE
    PERFORM public.cp_credit(v_uid, v_game.bet_amount::bigint, 'game_return', 'glass:' || p_game_id || ':return', 'glass:' || p_game_id || ':return');
    v_credited := v_game.bet_amount;
    v_profit := v_payout - v_game.bet_amount;
    SELECT funded_cp - spent_cp INTO v_available FROM public.cp_budget WHERE bucket = 'user_rewards' FOR UPDATE;
    v_profit := least(v_profit, greatest(coalesce(v_available, 0), 0));
    SELECT coalesce(valeur, 500) INTO v_cap FROM public.config_economie WHERE cle = 'cp_daily_profit_cap';
    v_cap := greatest(coalesce(v_cap, 500), 0);
    SELECT coalesce(sum(delta_cp), 0) INTO v_today FROM public.cp_ledger
      WHERE user_id = v_uid AND source IN ('game_profit', 'crash_profit') AND created_at >= current_date;
    v_profit := least(v_profit, greatest(v_cap - v_today, 0));
    IF v_profit > 0 THEN
      PERFORM public.cp_credit(v_uid, v_profit, 'game_profit', 'glass:' || p_game_id || ':profit', 'glass:' || p_game_id || ':profit', 'user_rewards');
      v_credited := v_credited + v_profit;
    END IF;
  END IF;

  UPDATE public.glass_games
     SET current_path = v_path, is_active = false, is_won = true, win_amount = v_credited, settled_at = now()
   WHERE id = p_game_id;

  RETURN jsonb_build_object('is_correct', true, 'is_completed', true, 'win_amount', v_credited);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_glass_win_secure(p_game_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.glass_games%ROWTYPE;
  v_len int;
  v_step numeric;
  v_payout bigint;
  v_credited bigint := 0;
  v_profit bigint;
  v_available bigint;
  v_cap bigint;
  v_today bigint;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  SELECT * INTO v_game FROM public.glass_games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND OR v_game.user_id <> v_uid THEN RAISE EXCEPTION 'Partie introuvable'; END IF;
  IF NOT v_game.is_active THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'win_amount', v_game.win_amount);
  END IF;

  v_len := coalesce(jsonb_array_length(v_game.current_path), 0);
  IF v_len = 0 THEN RAISE EXCEPTION 'Aucun pas validé'; END IF;
  SELECT c.step INTO v_step FROM public.glass_config(v_game.difficulty) c;
  v_payout := floor(v_game.bet_amount * (1 + v_len * coalesce(v_step, 0.2)))::bigint;

  IF v_payout <= v_game.bet_amount THEN
    PERFORM public.cp_credit(v_uid, v_payout, 'game_return', 'glass:' || p_game_id || ':return', 'glass:' || p_game_id || ':return');
    v_credited := v_payout;
  ELSE
    PERFORM public.cp_credit(v_uid, v_game.bet_amount::bigint, 'game_return', 'glass:' || p_game_id || ':return', 'glass:' || p_game_id || ':return');
    v_credited := v_game.bet_amount;
    v_profit := v_payout - v_game.bet_amount;
    SELECT funded_cp - spent_cp INTO v_available FROM public.cp_budget WHERE bucket = 'user_rewards' FOR UPDATE;
    v_profit := least(v_profit, greatest(coalesce(v_available, 0), 0));
    SELECT coalesce(valeur, 500) INTO v_cap FROM public.config_economie WHERE cle = 'cp_daily_profit_cap';
    v_cap := greatest(coalesce(v_cap, 500), 0);
    SELECT coalesce(sum(delta_cp), 0) INTO v_today FROM public.cp_ledger
      WHERE user_id = v_uid AND source IN ('game_profit', 'crash_profit') AND created_at >= current_date;
    v_profit := least(v_profit, greatest(v_cap - v_today, 0));
    IF v_profit > 0 THEN
      PERFORM public.cp_credit(v_uid, v_profit, 'game_profit', 'glass:' || p_game_id || ':profit', 'glass:' || p_game_id || ':profit', 'user_rewards');
      v_credited := v_credited + v_profit;
    END IF;
  END IF;

  UPDATE public.glass_games
     SET is_active = false, is_won = true, win_amount = v_credited, settled_at = now()
   WHERE id = p_game_id;

  RETURN jsonb_build_object('success', true, 'win_amount', v_credited);
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_glass_game(p_game_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  UPDATE public.glass_games
     SET is_active = false, is_won = false, win_amount = 0, settled_at = now()
   WHERE id = p_game_id AND user_id = v_uid AND is_active = true;
  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.glass_config(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.start_glass_game_secure(numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.step_glass_bridge(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_glass_win_secure(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fail_glass_game(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.glass_config(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_glass_game_secure(numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.step_glass_bridge(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_glass_win_secure(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fail_glass_game(uuid) TO authenticated;

COMMIT;

-- Capturer les traversées dans le circuit Arcade 2.0 (XP / classement, aucun CP créé).
CREATE OR REPLACE FUNCTION public.cp_arcade_capture_glass()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._cp_arcade_capture(
    NEW.user_id,
    'squidglass',
    'glass',
    'glass:' || NEW.id::text,
    NEW.bet_amount::bigint,
    NEW.win_amount,
    CASE WHEN NEW.bet_amount > 0 THEN round(NEW.win_amount::numeric / NEW.bet_amount, 2) ELSE 0 END,
    NULL
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cp_arcade_capture_glass ON public.glass_games;
CREATE TRIGGER cp_arcade_capture_glass
  AFTER UPDATE OF is_active ON public.glass_games
  FOR EACH ROW
  WHEN (OLD.is_active = true AND NEW.is_active = false)
  EXECUTE FUNCTION public.cp_arcade_capture_glass();

REVOKE ALL ON FUNCTION public.cp_arcade_capture_glass() FROM PUBLIC, anon;
