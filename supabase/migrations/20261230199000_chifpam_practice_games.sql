-- ChifPam Next — seuls les jeux à résultat serveur paient un profit
-- Date: 2026-12-30
--
-- Quiz, Biometric et Laser Vault calculent encore leur résultat côté client.
-- Ils restent jouables en entraînement : la mise est rendue, aucun profit
-- n'est crédité. Plinko et Mines exigent une ligne cp_game_results produite
-- par leur RPC serveur ; sans elle, le gain est nul.

BEGIN;

CREATE OR REPLACE FUNCTION public.cp_game_settle(p_ticket_id uuid, p_gain_cp bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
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
  ELSIF v_ticket.game IN ('plinko', 'mines', 'crash') THEN
    v_gain := 0;
  ELSE
    v_gain := least(greatest(coalesce(p_gain_cp, 0), 0), v_ticket.stake_cp);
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
$function$;

COMMIT;
