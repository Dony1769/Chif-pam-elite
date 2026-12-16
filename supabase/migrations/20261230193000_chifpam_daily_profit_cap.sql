-- ChifPam Next — plafond quotidien de profit pour toutes les parties
-- Date: 2026-12-30
--
-- Même si un jeu legacy accepte encore un gain envoyé par le navigateur,
-- le profit réellement crédité est borné par le budget et par un plafond
-- quotidien journalisé dans cp_ledger.

BEGIN;

INSERT INTO public.config_economie (cle, valeur)
VALUES ('cp_daily_profit_cap', 500)
ON CONFLICT (cle) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_cp_ledger_user_profit_day
  ON public.cp_ledger(user_id, created_at DESC)
  WHERE source IN ('game_profit', 'crash_profit');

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
  v_result public.cp_game_results%ROWTYPE;
  v_gain bigint;
  v_profit bigint;
  v_available bigint;
  v_daily_cap bigint;
  v_today_profit bigint;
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

  SELECT * INTO v_result FROM public.cp_game_results WHERE ticket_id = p_ticket_id;
  IF FOUND THEN
    v_gain := least(v_result.payout_cp, v_ticket.max_payout_cp);
  ELSE
    v_gain := least(greatest(coalesce(p_gain_cp, 0), 0), v_ticket.max_payout_cp);
  END IF;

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

    SELECT coalesce(valeur, 500) INTO v_daily_cap
      FROM public.config_economie WHERE cle = 'cp_daily_profit_cap';
    v_daily_cap := greatest(coalesce(v_daily_cap, 500), 0);
    SELECT coalesce(sum(delta_cp), 0) INTO v_today_profit
      FROM public.cp_ledger
     WHERE user_id = v_uid
       AND source IN ('game_profit', 'crash_profit')
       AND created_at >= current_date;
    v_profit := least(v_profit, greatest(v_daily_cap - v_today_profit, 0));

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

  RETURN jsonb_build_object(
    'settled', true,
    'payout_cp', v_credited,
    'balance', v_balance,
    'daily_profit_cap', v_daily_cap,
    'daily_profit_used', v_today_profit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cp_game_settle(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cp_game_settle(uuid, bigint) TO authenticated;

-- Crash : même plafond quotidien sur la part de bénéfice.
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
  v_daily_cap bigint;
  v_today_profit bigint;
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

  PERFORM public.cp_credit(v_uid, v_stake, 'crash_return', p_game_id::text,
                           'crash:' || p_game_id || ':return');
  v_credited := v_stake;

  IF v_profit > 0 THEN
    SELECT funded_cp - spent_cp INTO v_available
      FROM public.cp_budget WHERE bucket = 'user_rewards' FOR UPDATE;
    v_profit := least(v_profit, greatest(coalesce(v_available, 0), 0));

    SELECT coalesce(valeur, 500) INTO v_daily_cap
      FROM public.config_economie WHERE cle = 'cp_daily_profit_cap';
    v_daily_cap := greatest(coalesce(v_daily_cap, 500), 0);
    SELECT coalesce(sum(delta_cp), 0) INTO v_today_profit
      FROM public.cp_ledger
     WHERE user_id = v_uid
       AND source IN ('game_profit', 'crash_profit')
       AND created_at >= current_date;
    v_profit := least(v_profit, greatest(v_daily_cap - v_today_profit, 0));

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
    'balance', v_balance,
    'daily_profit_cap', v_daily_cap,
    'daily_profit_used', v_today_profit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.chifpam_crash_cashout(uuid, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chifpam_crash_cashout(uuid, numeric) TO authenticated;

COMMIT;
