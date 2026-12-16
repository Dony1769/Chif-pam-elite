-- ChifPam Next — clôture des tickets Mines expirés
-- Date: 2026-12-30
-- Un ticket abandonné ne doit pas rester "open" et bloquer la limite de 5 parties.

BEGIN;

CREATE OR REPLACE FUNCTION public.chifpam_mines_reveal(p_ticket_id uuid, p_cell integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.chifpam_mines_tickets%ROWTYPE;
  v_revealed integer[];
  v_count integer;
  v_mult numeric;
  v_payout bigint;
  v_settle jsonb;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_cell IS NULL OR p_cell < 0 OR p_cell > 24 THEN
    RAISE EXCEPTION 'Case invalide';
  END IF;

  SELECT * INTO v_row FROM public.chifpam_mines_tickets WHERE ticket_id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket introuvable';
  END IF;
  IF v_row.user_id <> v_uid THEN
    RAISE EXCEPTION 'Ticket non autorisé';
  END IF;
  IF v_row.status <> 'open' THEN
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object('closed', true, 'status', v_row.status, 'balance', v_balance, 'revealed', v_row.revealed, 'positions', v_row.mine_positions);
  END IF;
  IF v_row.created_at < now() - interval '30 minutes' THEN
    UPDATE public.chifpam_mines_tickets SET status = 'expired', payout_cp = 0, updated_at = now() WHERE ticket_id = p_ticket_id;
    INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
    VALUES (p_ticket_id, 'mines', 0, jsonb_build_object('expired', true))
    ON CONFLICT (ticket_id) DO NOTHING;
    PERFORM public.cp_game_settle(p_ticket_id, 0);
    UPDATE public.mines_games SET is_active = false, is_won = false, win_amount = 0, multiplier = 0 WHERE id = v_row.legacy_game_id;
    RETURN jsonb_build_object('closed', true, 'status', 'expired', 'balance', (SELECT jetons_cp FROM public.profiles WHERE id = v_uid));
  END IF;

  v_revealed := v_row.revealed;
  IF p_cell = ANY(v_revealed) THEN
    v_count := coalesce(array_length(v_revealed, 1), 0);
    v_mult := public._chifpam_mines_multiplier(v_row.mines_count, v_count);
    RETURN jsonb_build_object(
      'hit', false,
      'already', true,
      'revealed', v_revealed,
      'multiplier', v_mult,
      'payout_cp', floor(v_row.bet_cp * v_mult)::bigint,
      'balance', (SELECT jetons_cp FROM public.profiles WHERE id = v_uid)
    );
  END IF;

  IF p_cell = ANY(v_row.mine_positions) THEN
    UPDATE public.chifpam_mines_tickets
       SET status = 'lost', payout_cp = 0, updated_at = now()
     WHERE ticket_id = p_ticket_id;

    INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
    VALUES (
      p_ticket_id,
      'mines',
      0,
      jsonb_build_object('hit', p_cell, 'positions', to_jsonb(v_row.mine_positions), 'revealed', to_jsonb(v_revealed))
    );

    v_settle := public.cp_game_settle(p_ticket_id, 0);
    v_balance := coalesce((v_settle->>'balance')::bigint, 0);

    UPDATE public.mines_games
       SET is_active = false, is_won = false, win_amount = 0, multiplier = 0
     WHERE id = v_row.legacy_game_id;

    RETURN jsonb_build_object(
      'hit', true,
      'revealed', v_revealed,
      'positions', v_row.mine_positions,
      'payout_cp', 0,
      'balance', v_balance
    );
  END IF;

  v_revealed := array_append(v_revealed, p_cell);
  v_count := array_length(v_revealed, 1);
  v_mult := public._chifpam_mines_multiplier(v_row.mines_count, v_count);
  v_payout := floor(v_row.bet_cp * v_mult)::bigint;

  UPDATE public.chifpam_mines_tickets
     SET revealed = v_revealed, updated_at = now()
   WHERE ticket_id = p_ticket_id;

  RETURN jsonb_build_object(
    'hit', false,
    'revealed', v_revealed,
    'multiplier', v_mult,
    'payout_cp', v_payout,
    'balance', (SELECT jetons_cp FROM public.profiles WHERE id = v_uid)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_mines_cashout(p_ticket_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.chifpam_mines_tickets%ROWTYPE;
  v_count integer;
  v_mult numeric;
  v_payout bigint;
  v_settle jsonb;
  v_credited bigint;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT * INTO v_row FROM public.chifpam_mines_tickets WHERE ticket_id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket introuvable';
  END IF;
  IF v_row.user_id <> v_uid THEN
    RAISE EXCEPTION 'Ticket non autorisé';
  END IF;
  IF v_row.status <> 'open' THEN
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object('settled', false, 'status', v_row.status, 'balance', v_balance, 'revealed', v_row.revealed, 'positions', v_row.mine_positions);
  END IF;
  IF v_row.created_at < now() - interval '30 minutes' THEN
    UPDATE public.chifpam_mines_tickets SET status = 'expired', payout_cp = 0, updated_at = now() WHERE ticket_id = p_ticket_id;
    INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
    VALUES (p_ticket_id, 'mines', 0, jsonb_build_object('expired', true))
    ON CONFLICT (ticket_id) DO NOTHING;
    PERFORM public.cp_game_settle(p_ticket_id, 0);
    UPDATE public.mines_games SET is_active = false, is_won = false, win_amount = 0, multiplier = 0 WHERE id = v_row.legacy_game_id;
    RETURN jsonb_build_object('settled', false, 'status', 'expired', 'balance', (SELECT jetons_cp FROM public.profiles WHERE id = v_uid), 'revealed', v_row.revealed, 'positions', v_row.mine_positions);
  END IF;

  v_count := coalesce(array_length(v_row.revealed, 1), 0);
  IF v_count < 1 THEN
    RAISE EXCEPTION 'Révélez au moins une case avant d’encaisser';
  END IF;

  v_mult := public._chifpam_mines_multiplier(v_row.mines_count, v_count);
  v_payout := floor(v_row.bet_cp * v_mult)::bigint;

  INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
  VALUES (
    p_ticket_id,
    'mines',
    v_payout,
    jsonb_build_object('multiplier', v_mult, 'positions', to_jsonb(v_row.mine_positions), 'revealed', to_jsonb(v_row.revealed))
  );

  v_settle := public.cp_game_settle(p_ticket_id, v_payout);
  v_credited := coalesce((v_settle->>'payout_cp')::bigint, 0);
  v_balance := coalesce((v_settle->>'balance')::bigint, 0);

  UPDATE public.chifpam_mines_tickets
     SET status = 'cashed', payout_cp = v_credited, updated_at = now()
   WHERE ticket_id = p_ticket_id;

  UPDATE public.mines_games
     SET is_active = false, is_won = true, win_amount = v_credited, multiplier = v_mult
   WHERE id = v_row.legacy_game_id;

  RETURN jsonb_build_object(
    'settled', true,
    'multiplier', v_mult,
    'computed_payout_cp', v_payout,
    'payout_cp', v_credited,
    'balance', v_balance,
    'revealed', v_row.revealed,
    'positions', v_row.mine_positions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.chifpam_mines_reveal(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_mines_cashout(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chifpam_mines_reveal(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_mines_cashout(uuid) TO authenticated, service_role;

COMMIT;
