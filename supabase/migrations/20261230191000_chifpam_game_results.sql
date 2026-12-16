-- ChifPam Next — résultats de partie calculés côté serveur
-- Date: 2026-12-30
--
-- cp_game_settle acceptait le gain envoyé par le navigateur (plafonné, mais
-- toujours choisi par le client). Les jeux qui publient un résultat serveur
-- dans cp_game_results voient ce gain remplacé par le gain réel.

BEGIN;

CREATE TABLE IF NOT EXISTS public.cp_game_results (
  ticket_id uuid PRIMARY KEY REFERENCES public.cp_game_tickets(id) ON DELETE CASCADE,
  game text NOT NULL,
  payout_cp bigint NOT NULL CHECK (payout_cp >= 0),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cp_game_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cp_game_results FROM authenticated, anon;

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

REVOKE ALL ON FUNCTION public.cp_game_settle(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cp_game_settle(uuid, bigint) TO authenticated;

-- ---------------------------------------------------------------------------
-- Plinko : trajectoire et gain tirés par le serveur
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chifpam_plinko_drop(
  p_bet bigint,
  p_rows integer DEFAULT 16
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_bet bigint := floor(coalesce(p_bet, 0));
  v_ticket jsonb;
  v_ticket_id uuid;
  v_balance bigint;
  v_bytes bytea;
  v_path integer[] := '{}';
  v_final integer := 0;
  v_mult numeric;
  v_effective numeric;
  v_payout bigint;
  i integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF v_bet < 10 OR v_bet > 5000 THEN
    RAISE EXCEPTION 'Mise invalide (10 à 5000 CP)';
  END IF;
  IF coalesce(p_rows, 16) <> 16 THEN
    RAISE EXCEPTION 'Configuration Plinko invalide';
  END IF;

  v_ticket := public.cp_game_start('plinko', v_bet, 5, 'plinko');
  v_ticket_id := (v_ticket->>'ticket_id')::uuid;
  v_balance := (v_ticket->>'balance')::bigint;

  v_bytes := gen_random_bytes(16);
  FOR i IN 0..15 LOOP
    v_path := array_append(v_path, get_byte(v_bytes, i) % 2);
    v_final := v_final + (get_byte(v_bytes, i) % 2);
  END LOOP;

  v_mult := (ARRAY[1000, 15, 5, 2.5, 1.5, 0.5, 0.2, 0.2, 0.1, 0.1, 0.2, 0.5, 1.5, 2.5, 5, 15, 1000])[v_final + 1];
  v_effective := least(v_mult, 5);
  v_payout := floor(v_bet * v_effective)::bigint;

  INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
  VALUES (
    v_ticket_id,
    'plinko',
    v_payout,
    jsonb_build_object('path', to_jsonb(v_path), 'final_pos', v_final, 'multiplier', v_effective)
  );

  RETURN jsonb_build_object(
    'ticket_id', v_ticket_id,
    'path', to_jsonb(v_path),
    'final_pos', v_final,
    'multiplier', v_effective,
    'payout_cp', v_payout,
    'balance', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.chifpam_plinko_drop(bigint, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chifpam_plinko_drop(bigint, integer) TO authenticated;

COMMIT;
