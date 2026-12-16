-- ChifPam Next — Mines autoritaire côté serveur
-- Date: 2026-12-30
--
-- Les positions des mines, les multiplicateurs et l'encaissement sont
-- calculés en SQL. Le client ne fournit plus ni payout ni position.

BEGIN;

CREATE TABLE IF NOT EXISTS public.chifpam_mines_tickets (
  ticket_id uuid PRIMARY KEY REFERENCES public.cp_game_tickets(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  legacy_game_id uuid,
  bet_cp bigint NOT NULL CHECK (bet_cp > 0),
  mines_count integer NOT NULL CHECK (mines_count BETWEEN 1 AND 24),
  mine_positions integer[] NOT NULL,
  revealed integer[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cashed', 'lost', 'expired')),
  payout_cp bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chifpam_mines_user_status
  ON public.chifpam_mines_tickets (user_id, status, created_at DESC);

ALTER TABLE public.chifpam_mines_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chifpam_mines_select_own" ON public.chifpam_mines_tickets;
CREATE POLICY "chifpam_mines_select_own" ON public.chifpam_mines_tickets
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.chifpam_mines_tickets FROM PUBLIC, anon;
GRANT SELECT ON public.chifpam_mines_tickets TO authenticated;

CREATE OR REPLACE FUNCTION public._chifpam_mines_multiplier(p_mines integer, p_revealed integer)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_survival numeric := 1;
  i integer;
BEGIN
  IF p_revealed <= 0 THEN
    RETURN 1;
  END IF;
  FOR i IN 0..p_revealed - 1 LOOP
    IF 25 - p_mines - i <= 0 THEN
      RETURN 5;
    END IF;
    v_survival := v_survival * ((25 - p_mines - i)::numeric / (25 - i));
  END LOOP;
  IF v_survival <= 0 THEN
    RETURN 5;
  END IF;
  RETURN least(5, round(0.97 / v_survival, 2));
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_mines_start(p_bet bigint, p_mines integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bet bigint := floor(coalesce(p_bet, 0));
  v_mines integer := coalesce(p_mines, 12);
  v_ticket jsonb;
  v_ticket_id uuid;
  v_positions integer[];
  v_game_id uuid;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF v_bet < 25 OR v_bet > 5000 THEN
    RAISE EXCEPTION 'Mise invalide (25 à 5000 CP)';
  END IF;
  IF v_mines < 1 OR v_mines > 24 THEN
    RAISE EXCEPTION 'Nombre de mines invalide (1 à 24)';
  END IF;

  SELECT array_agg(pos) INTO v_positions
    FROM (
      SELECT i AS pos
        FROM generate_series(0, 24) AS i
       ORDER BY extensions.gen_random_bytes(4)
       LIMIT v_mines
    ) AS picked;

  v_ticket := public.cp_game_start('mines', v_bet, 5, 'mines');
  v_ticket_id := (v_ticket->>'ticket_id')::uuid;
  v_balance := (v_ticket->>'balance')::bigint;

  INSERT INTO public.mines_games (user_id, bet_amount, mines_count, mine_positions, difficulty_level, is_active)
  VALUES (
    v_uid, v_bet, v_mines, v_positions,
    CASE WHEN v_mines <= 8 THEN 'facile' WHEN v_mines <= 12 THEN 'intermédiaire' ELSE 'difficile' END,
    true
  )
  RETURNING id INTO v_game_id;

  INSERT INTO public.chifpam_mines_tickets (ticket_id, user_id, legacy_game_id, bet_cp, mines_count, mine_positions)
  VALUES (v_ticket_id, v_uid, v_game_id, v_bet, v_mines, v_positions);

  RETURN jsonb_build_object(
    'ticket_id', v_ticket_id,
    'game_id', v_game_id,
    'mines_count', v_mines,
    'balance', v_balance
  );
END;
$$;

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
    UPDATE public.chifpam_mines_tickets SET status = 'expired', updated_at = now() WHERE ticket_id = p_ticket_id;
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
       SET is_active = false, payout = 0, status = 'lost'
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
     SET is_active = false, payout = v_credited, status = 'won'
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

CREATE OR REPLACE FUNCTION public.chifpam_mines_forfeit(p_ticket_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.chifpam_mines_tickets%ROWTYPE;
  v_settle jsonb;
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
    RETURN jsonb_build_object('settled', false, 'status', v_row.status);
  END IF;

  INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
  VALUES (p_ticket_id, 'mines', 0, jsonb_build_object('forfeit', true, 'positions', to_jsonb(v_row.mine_positions)));

  v_settle := public.cp_game_settle(p_ticket_id, 0);

  UPDATE public.chifpam_mines_tickets SET status = 'lost', payout_cp = 0, updated_at = now() WHERE ticket_id = p_ticket_id;
  UPDATE public.mines_games SET is_active = false, payout = 0, status = 'lost' WHERE id = v_row.legacy_game_id;

  RETURN jsonb_build_object(
    'settled', true,
    'payout_cp', 0,
    'balance', coalesce((v_settle->>'balance')::bigint, 0),
    'positions', v_row.mine_positions
  );
END;
$$;

REVOKE ALL ON FUNCTION public._chifpam_mines_multiplier(integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_mines_start(bigint, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_mines_reveal(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_mines_cashout(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_mines_forfeit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chifpam_mines_start(bigint, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_mines_reveal(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_mines_cashout(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_mines_forfeit(uuid) TO authenticated, service_role;

COMMIT;
