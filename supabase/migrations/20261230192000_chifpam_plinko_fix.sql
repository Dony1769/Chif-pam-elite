-- ChifPam Next — corriger l'appel pgcrypto de Plinko
-- Date: 2026-12-30

BEGIN;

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

  v_bytes := extensions.gen_random_bytes(16);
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
