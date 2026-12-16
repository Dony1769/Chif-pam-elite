-- ChifPam Next — stocke la mise du quiz dans le ticket
-- Date: 2026-12-30
BEGIN;
ALTER TABLE public.chifpam_quiz_tickets
  ADD COLUMN IF NOT EXISTS stake_cp bigint NOT NULL DEFAULT 0;
UPDATE public.chifpam_quiz_tickets q
   SET stake_cp = t.stake_cp
  FROM public.cp_game_tickets t
 WHERE t.id = q.ticket_id AND q.stake_cp = 0;
CREATE OR REPLACE FUNCTION public.chifpam_quiz_start(p_stake_cp bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stake bigint := floor(coalesce(p_stake_cp, 0));
  v_start jsonb;
  v_ticket uuid;
  v_ids uuid[];
  v_questions jsonb;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF v_stake < 25 THEN
    RAISE EXCEPTION 'Mise minimale : 25 CP';
  END IF;

  SELECT array_agg(id) INTO v_ids
    FROM (
      SELECT id FROM public.arena_questions
       WHERE active = true
       ORDER BY random()
       LIMIT 5
    ) q;
  IF coalesce(array_length(v_ids, 1), 0) < 5 THEN
    RAISE EXCEPTION 'Banque de questions insuffisante';
  END IF;

  v_start := public.cp_game_start('quiz', v_stake, 4, 'quiz:' || gen_random_uuid()::text);
  v_ticket := (v_start->>'ticket_id')::uuid;

  INSERT INTO public.chifpam_quiz_tickets (ticket_id, user_id, question_ids, stake_cp)
  VALUES (v_ticket, v_uid, v_ids, v_stake);

  SELECT jsonb_agg(jsonb_build_object(
           'id', q.id,
           'prompt', q.prompt,
           'options', q.options,
           'category', q.category,
           'difficulty', q.difficulty
         ) ORDER BY u.ord)
    INTO v_questions
    FROM unnest(v_ids) WITH ORDINALITY AS u(id, ord)
    JOIN public.arena_questions q ON q.id = u.id;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ticket_id', v_ticket,
    'stake_cp', v_stake,
    'max_payout_cp', (v_start->>'max_payout_cp')::bigint,
    'balance', v_balance,
    'questions', v_questions
  );
END;
$$;
COMMIT;
