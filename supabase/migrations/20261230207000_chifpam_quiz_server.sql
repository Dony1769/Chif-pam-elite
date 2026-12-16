-- ChifPam Next — Quiz autoritaire côté serveur
-- Date: 2026-12-30
-- Les questions viennent de arena_questions. Le client ne reçoit jamais
-- correct_index avant d'avoir répondu. Le résultat et le gain sont calculés en SQL.

BEGIN;

CREATE TABLE IF NOT EXISTS public.chifpam_quiz_tickets (
  ticket_id uuid PRIMARY KEY REFERENCES public.cp_game_tickets(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  question_ids uuid[] NOT NULL,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  current_index integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'finished', 'expired', 'forfeited')),
  payout_cp bigint NOT NULL DEFAULT 0,
  question_started_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS chifpam_quiz_tickets_user_idx
  ON public.chifpam_quiz_tickets (user_id, created_at DESC);

ALTER TABLE public.chifpam_quiz_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chifpam_quiz_tickets_select_own" ON public.chifpam_quiz_tickets;
CREATE POLICY "chifpam_quiz_tickets_select_own" ON public.chifpam_quiz_tickets
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.chifpam_quiz_tickets FROM PUBLIC, anon;
GRANT SELECT ON public.chifpam_quiz_tickets TO authenticated;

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

  INSERT INTO public.chifpam_quiz_tickets (ticket_id, user_id, question_ids)
  VALUES (v_ticket, v_uid, v_ids);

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

CREATE OR REPLACE FUNCTION public.chifpam_quiz_answer(p_ticket_id uuid, p_choice smallint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ticket public.chifpam_quiz_tickets%ROWTYPE;
  v_q public.arena_questions%ROWTYPE;
  v_next integer;
  v_correct smallint;
  v_ok boolean;
  v_timed_out boolean;
  v_correct_count integer;
  v_payout bigint := 0;
  v_settle jsonb;
  v_balance bigint;
  v_actual bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_choice IS NULL OR p_choice < -1 OR p_choice > 3 THEN
    RAISE EXCEPTION 'Réponse invalide';
  END IF;

  SELECT * INTO v_ticket FROM public.chifpam_quiz_tickets WHERE ticket_id = p_ticket_id FOR UPDATE;
  IF NOT FOUND OR v_ticket.user_id <> v_uid THEN
    RAISE EXCEPTION 'Ticket introuvable';
  END IF;

  IF v_ticket.status <> 'open' THEN
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object('finished', true, 'closed', true, 'status', v_ticket.status, 'balance', v_balance, 'payout_cp', v_ticket.payout_cp);
  END IF;

  IF v_ticket.created_at < now() - interval '15 minutes' THEN
    INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
    VALUES (p_ticket_id, 'quiz', 0, jsonb_build_object('expired', true))
    ON CONFLICT (ticket_id) DO NOTHING;
    v_settle := public.cp_game_settle(p_ticket_id, 0);
    UPDATE public.chifpam_quiz_tickets
       SET status = 'expired', payout_cp = 0, finished_at = now()
     WHERE ticket_id = p_ticket_id;
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object('finished', true, 'status', 'expired', 'payout_cp', 0, 'balance', v_balance);
  END IF;

  v_next := v_ticket.current_index + 1;
  SELECT * INTO v_q FROM public.arena_questions WHERE id = v_ticket.question_ids[v_next];
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Question introuvable';
  END IF;

  v_timed_out := now() > v_ticket.question_started_at + interval '20 seconds';
  v_correct := v_q.correct_index;
  v_ok := (p_choice = v_correct) AND NOT v_timed_out AND p_choice >= 0;
  v_correct_count := v_ticket.correct_count + CASE WHEN v_ok THEN 1 ELSE 0 END;

  IF v_next >= array_length(v_ticket.question_ids, 1) THEN
    v_payout := CASE v_correct_count
      WHEN 5 THEN v_ticket.stake_cp * 4
      WHEN 4 THEN v_ticket.stake_cp * 2
      WHEN 3 THEN floor(v_ticket.stake_cp * 1.2)::bigint
      ELSE 0
    END;
    INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
    VALUES (p_ticket_id, 'quiz', v_payout, jsonb_build_object(
      'correct_count', v_correct_count,
      'questions', array_length(v_ticket.question_ids, 1),
      'answers', v_ticket.answers || jsonb_build_array(jsonb_build_object('index', v_next - 1, 'choice', p_choice, 'correct', v_ok, 'timed_out', v_timed_out))
    ))
    ON CONFLICT (ticket_id) DO NOTHING;
    v_settle := public.cp_game_settle(p_ticket_id, v_payout);
    v_actual := coalesce((v_settle->>'payout_cp')::bigint, 0);
    UPDATE public.chifpam_quiz_tickets
       SET status = 'finished',
           current_index = v_next,
           correct_count = v_correct_count,
           payout_cp = v_actual,
           answers = v_ticket.answers || jsonb_build_array(jsonb_build_object('index', v_next - 1, 'choice', p_choice, 'correct', v_ok, 'timed_out', v_timed_out)),
           finished_at = now()
     WHERE ticket_id = p_ticket_id;
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object(
      'finished', true,
      'correct_index', v_correct,
      'correct_count', v_correct_count,
      'payout_cp', v_actual,
      'balance', v_balance,
      'timed_out', v_timed_out
    );
  END IF;

  UPDATE public.chifpam_quiz_tickets
     SET current_index = v_next,
         correct_count = v_correct_count,
         answers = v_ticket.answers || jsonb_build_array(jsonb_build_object('index', v_next - 1, 'choice', p_choice, 'correct', v_ok, 'timed_out', v_timed_out)),
         question_started_at = now()
   WHERE ticket_id = p_ticket_id;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
  RETURN jsonb_build_object(
    'finished', false,
    'correct_index', v_correct,
    'correct_count', v_correct_count,
    'next_index', v_next,
    'balance', v_balance,
    'timed_out', v_timed_out
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_quiz_forfeit(p_ticket_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ticket public.chifpam_quiz_tickets%ROWTYPE;
  v_settle jsonb;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT * INTO v_ticket FROM public.chifpam_quiz_tickets WHERE ticket_id = p_ticket_id FOR UPDATE;
  IF NOT FOUND OR v_ticket.user_id <> v_uid THEN
    RAISE EXCEPTION 'Ticket introuvable';
  END IF;
  IF v_ticket.status <> 'open' THEN
    SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object('status', v_ticket.status, 'balance', v_balance);
  END IF;

  INSERT INTO public.cp_game_results (ticket_id, game, payout_cp, detail)
  VALUES (p_ticket_id, 'quiz', 0, jsonb_build_object('forfeit', true))
  ON CONFLICT (ticket_id) DO NOTHING;
  v_settle := public.cp_game_settle(p_ticket_id, 0);
  UPDATE public.chifpam_quiz_tickets
     SET status = 'forfeited', payout_cp = 0, finished_at = now()
   WHERE ticket_id = p_ticket_id;
  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
  RETURN jsonb_build_object('status', 'forfeited', 'payout_cp', 0, 'balance', v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.chifpam_quiz_start(bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_quiz_answer(uuid, smallint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_quiz_forfeit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chifpam_quiz_start(bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_quiz_answer(uuid, smallint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_quiz_forfeit(uuid) TO authenticated, service_role;

COMMIT;
