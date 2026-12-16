-- ChifPam Next — prélèvement d'arène (10 %) et répartition du prize pool
-- Date: 2026-12-30
--
-- Le pot était intégralement redistribué aux joueurs. La plateforme prélève
-- désormais 10 % pour sa réserve, les 90 % restants forment le prize pool.
-- Les remboursements (annulation, égalité, forfait général) restent intégraux.

BEGIN;

CREATE OR REPLACE FUNCTION public._arena_finish(p_match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.arena_matches%ROWTYPE;
  v_count integer;
  v_answered integer;
  v_pot bigint;
  v_rake bigint;
  v_prize_pool bigint;
  v_ranking jsonb;
  v_winner_ids jsonb := '[]'::jsonb;
  v_payouts jsonb := '{}'::jsonb;
  v_row record;
  v_rank integer;
  v_share bigint;
  v_first bigint;
  v_second bigint;
  v_refund boolean := false;
  v_team_a integer;
  v_team_b integer;
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND OR v_match.status NOT IN ('live', 'settling') THEN
    RETURN;
  END IF;

  SELECT count(*) INTO v_count FROM public.arena_participants WHERE match_id = p_match_id;
  SELECT count(*) INTO v_answered FROM public.arena_answers WHERE match_id = p_match_id;
  v_pot := v_match.stake_cp * v_count;
  v_rake := CASE WHEN v_pot > 0 THEN floor(v_pot * 0.10)::bigint ELSE 0 END;
  v_prize_pool := greatest(v_pot - v_rake, 0);

  IF v_count = 0 THEN
    UPDATE public.arena_matches SET status = 'cancelled', ended_at = now() WHERE id = p_match_id;
    RETURN;
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.rank), '[]'::jsonb)
    INTO v_ranking
  FROM (
    SELECT p.user_id,
           coalesce(pr.username, 'Joueur') AS username,
           p.team,
           p.score,
           p.total_response_ms,
           row_number() OVER (ORDER BY p.score DESC, p.total_response_ms ASC, p.joined_at ASC) AS rank
      FROM public.arena_participants p
      LEFT JOIN public.profiles pr ON pr.id = p.user_id
     WHERE p.match_id = p_match_id
  ) r;

  IF v_answered = 0 OR v_count = 1 THEN
    v_refund := true;
  END IF;

  IF v_match.mode LIKE 'team%' THEN
    SELECT coalesce(sum(score), 0) INTO v_team_a FROM public.arena_participants WHERE match_id = p_match_id AND team = 'A';
    SELECT coalesce(sum(score), 0) INTO v_team_b FROM public.arena_participants WHERE match_id = p_match_id AND team = 'B';
    IF v_team_a = v_team_b THEN
      v_refund := true;
    END IF;
  ELSIF v_match.mode = 'duel' THEN
    IF jsonb_array_length(v_ranking) >= 2
       AND (v_ranking->0->>'score') = (v_ranking->1->>'score')
       AND (v_ranking->0->>'total_response_ms') = (v_ranking->1->>'total_response_ms') THEN
      v_refund := true;
    END IF;
  END IF;

  IF v_refund THEN
    FOR v_row IN SELECT * FROM public.arena_participants WHERE match_id = p_match_id LOOP
      IF v_match.stake_cp > 0 THEN
        PERFORM public.cp_credit(v_row.user_id, v_match.stake_cp, 'arena_refund', p_match_id::text,
          'arena:' || p_match_id || ':' || v_row.user_id || ':refund');
      END IF;
      v_payouts := jsonb_set(v_payouts, ARRAY[v_row.user_id::text], to_jsonb(v_match.stake_cp));
      PERFORM public.chifpam_notify(v_row.user_id, 'Partie annulée', 'La partie a été annulée, votre mise a été remboursée.', 'info', '/client/arena');
    END LOOP;

    UPDATE public.arena_matches
       SET status = 'completed',
           ended_at = now(),
           result = jsonb_build_object('refunded', true, 'pot_cp', v_pot, 'rake_cp', 0,
                                       'prize_pool_cp', v_pot, 'payouts', v_payouts,
                                       'winner_ids', '[]'::jsonb, 'ranking', v_ranking)
     WHERE id = p_match_id;
    RETURN;
  END IF;

  IF v_match.mode = 'duel' THEN
    v_winner_ids := jsonb_build_array(v_ranking->0->>'user_id');
    v_payouts := jsonb_build_object(v_ranking->0->>'user_id', v_prize_pool);
  ELSIF v_match.mode = 'ffa3' THEN
    v_winner_ids := jsonb_build_array(v_ranking->0->>'user_id');
    v_first := floor(v_prize_pool * 0.6);
    v_second := floor(v_prize_pool * 0.3);
    FOR i IN 0..least(2, jsonb_array_length(v_ranking) - 1) LOOP
      v_rank := i + 1;
      v_share := CASE v_rank WHEN 1 THEN v_first WHEN 2 THEN v_second ELSE v_prize_pool - v_first - v_second END;
      v_payouts := jsonb_set(v_payouts, ARRAY[v_ranking->i->>'user_id'], to_jsonb(v_share));
    END LOOP;
  ELSE
    SELECT coalesce(jsonb_agg(x.user_id), '[]'::jsonb) INTO v_winner_ids
      FROM (
        SELECT p.user_id
          FROM public.arena_participants p
         WHERE p.match_id = p_match_id
           AND p.team = (SELECT team FROM public.arena_participants
                          WHERE match_id = p_match_id
                          GROUP BY team
                          ORDER BY sum(score) DESC, sum(total_response_ms) ASC
                          LIMIT 1)
      ) x;
    SELECT count(*) INTO v_count FROM jsonb_array_elements(v_winner_ids);
    FOR i IN 0..greatest(jsonb_array_length(v_winner_ids) - 1, 0) LOOP
      v_share := CASE WHEN i = 0 THEN v_prize_pool - (floor(v_prize_pool / greatest(v_count, 1)) * (v_count - 1)) ELSE floor(v_prize_pool / greatest(v_count, 1)) END;
      v_payouts := jsonb_set(v_payouts, ARRAY[v_winner_ids->>i], to_jsonb(v_share));
    END LOOP;
  END IF;

  IF v_rake > 0 THEN
    UPDATE public.cp_budget
       SET funded_cp = funded_cp + v_rake, updated_at = now()
     WHERE bucket = 'platform';
    INSERT INTO public.cp_budget_events (bucket, delta_cp, reason, reference)
    VALUES ('platform', v_rake, 'arena_rake', p_match_id::text);
  END IF;

  FOR v_row IN SELECT key::uuid AS user_id, value::bigint AS amount FROM jsonb_each_text(v_payouts) LOOP
    IF v_row.amount > 0 THEN
      PERFORM public.cp_credit(v_row.user_id, v_row.amount, 'arena_prize', p_match_id::text,
        'arena:' || p_match_id || ':' || v_row.user_id || ':prize',
        NULL,
        jsonb_build_object('match_id', p_match_id));
      PERFORM public.chifpam_notify(v_row.user_id, 'Gain d’arène', 'Vous remportez ' || v_row.amount || ' CP. Félicitations !', 'success', '/client/arena');
    ELSE
      PERFORM public.chifpam_notify(v_row.user_id, 'Partie terminée', 'La partie est terminée. Retrouvez le classement dans l’Arène.', 'info', '/client/arena');
    END IF;
  END LOOP;

  UPDATE public.arena_matches
     SET status = 'completed',
         ended_at = now(),
         result = jsonb_build_object(
           'refunded', false,
           'pot_cp', v_pot,
           'rake_cp', v_rake,
           'prize_pool_cp', v_prize_pool,
           'ranking', v_ranking,
           'winner_ids', v_winner_ids,
           'payouts', v_payouts
         )
   WHERE id = p_match_id;
END;
$$;

COMMIT;
