-- ChifPam Arena — duels 1v1, parties à 3, équipes 2v2 et 3v3
-- Date: 2026-12-30
--
-- Le serveur tire les questions, garde les bonnes réponses, chronomètre,
-- calcule les scores et distribue la cagnotte. Le client ne reçoit jamais
-- les réponses avant d'avoir répondu.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Banque de questions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.arena_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt text NOT NULL,
  options jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4),
  correct_index smallint NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  difficulty text NOT NULL DEFAULT 'moyen' CHECK (difficulty IN ('facile', 'moyen', 'difficile')),
  category text NOT NULL DEFAULT 'culture',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (prompt)
);

ALTER TABLE public.arena_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS arena_questions_admin_read ON public.arena_questions;
CREATE POLICY arena_questions_admin_read ON public.arena_questions
  FOR SELECT TO authenticated USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. Matchs, participants, réponses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.arena_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  mode text NOT NULL CHECK (mode IN ('duel', 'ffa3', 'team2v2', 'team3v3')),
  game text NOT NULL DEFAULT 'quiz' CHECK (game IN ('quiz')),
  status text NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'live', 'settling', 'completed', 'cancelled')),
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  stake_cp bigint NOT NULL DEFAULT 0 CHECK (stake_cp >= 0),
  capacity smallint NOT NULL CHECK (capacity BETWEEN 2 AND 6),
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_ids uuid[] NOT NULL DEFAULT '{}',
  current_index integer NOT NULL DEFAULT 0,
  question_started_at timestamptz,
  question_deadline_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_arena_matches_status ON public.arena_matches(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_matches_lobby ON public.arena_matches(mode, stake_cp, status) WHERE status = 'lobby';

CREATE TABLE IF NOT EXISTS public.arena_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.arena_matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team text CHECK (team IN ('A', 'B')),
  seat smallint NOT NULL,
  score integer NOT NULL DEFAULT 0,
  total_response_ms bigint NOT NULL DEFAULT 0,
  forfeited_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_arena_participants_user ON public.arena_participants(user_id, joined_at DESC);
CREATE INDEX IF NOT EXISTS idx_arena_participants_match ON public.arena_participants(match_id);

CREATE TABLE IF NOT EXISTS public.arena_answers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES public.arena_matches(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.arena_questions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  choice smallint NOT NULL CHECK (choice BETWEEN 0 AND 3),
  is_correct boolean NOT NULL,
  response_ms integer NOT NULL DEFAULT 0,
  answered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, question_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_arena_answers_match ON public.arena_answers(match_id, question_id);

CREATE TABLE IF NOT EXISTS public.arena_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES public.arena_matches(id) ON DELETE CASCADE,
  user_id uuid,
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.arena_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenger_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opponent_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('duel', 'ffa3', 'team2v2', 'team3v3')),
  stake_cp bigint NOT NULL DEFAULT 0 CHECK (stake_cp >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  match_id uuid REFERENCES public.arena_matches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '1 hour'),
  CHECK (challenger_id <> opponent_id)
);

CREATE INDEX IF NOT EXISTS idx_arena_challenges_opponent ON public.arena_challenges(opponent_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.arena_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  color text NOT NULL DEFAULT '#5eead4',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.arena_team_members (
  team_id uuid NOT NULL REFERENCES public.arena_teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 3. RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.arena_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS arena_matches_read ON public.arena_matches;
CREATE POLICY arena_matches_read ON public.arena_matches
  FOR SELECT TO authenticated
  USING (
    visibility = 'public'
    OR host_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.arena_participants p WHERE p.match_id = arena_matches.id AND p.user_id = auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS arena_participants_read_own ON public.arena_participants;
CREATE POLICY arena_participants_read_own ON public.arena_participants
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS arena_answers_read_own ON public.arena_answers;
CREATE POLICY arena_answers_read_own ON public.arena_answers
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS arena_events_admin ON public.arena_events;
CREATE POLICY arena_events_admin ON public.arena_events
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS arena_challenges_read_own ON public.arena_challenges;
CREATE POLICY arena_challenges_read_own ON public.arena_challenges
  FOR SELECT TO authenticated
  USING (challenger_id = auth.uid() OR opponent_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS arena_teams_read ON public.arena_teams;
CREATE POLICY arena_teams_read ON public.arena_teams
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS arena_team_members_read ON public.arena_team_members;
CREATE POLICY arena_team_members_read ON public.arena_team_members
  FOR SELECT TO authenticated USING (true);

-- ---------------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arena_capacity(p_mode text)
RETURNS smallint
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE p_mode
    WHEN 'duel' THEN 2::smallint
    WHEN 'ffa3' THEN 3::smallint
    WHEN 'team2v2' THEN 4::smallint
    WHEN 'team3v3' THEN 6::smallint
    ELSE 0::smallint
  END;
$$;

CREATE OR REPLACE FUNCTION public.arena_code()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_out text := '';
  i integer;
BEGIN
  FOR i IN 1..6 LOOP
    v_out := v_out || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
  END LOOP;
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION public._arena_add_participant(p_match_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.arena_matches%ROWTYPE;
  v_seat smallint;
  v_team text;
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND OR v_match.status <> 'lobby' THEN
    RAISE EXCEPTION 'Cette partie n’accepte plus de joueurs';
  END IF;
  IF v_match.expires_at < now() THEN
    RAISE EXCEPTION 'Cette partie a expiré';
  END IF;

  SELECT count(*) + 1 INTO v_seat FROM public.arena_participants WHERE match_id = p_match_id;
  IF v_seat > v_match.capacity THEN
    RAISE EXCEPTION 'La partie est complète';
  END IF;

  IF EXISTS (SELECT 1 FROM public.arena_participants WHERE match_id = p_match_id AND user_id = p_user_id) THEN
    RETURN;
  END IF;

  IF v_match.mode LIKE 'team%' THEN
    v_team := CASE WHEN v_seat % 2 = 1 THEN 'A' ELSE 'B' END;
  ELSE
    v_team := NULL;
  END IF;

  IF v_match.stake_cp > 0 THEN
    PERFORM public.cp_debit(p_user_id, v_match.stake_cp, 'arena_stake', p_match_id::text,
      'arena:' || p_match_id || ':' || p_user_id || ':stake');
  END IF;

  INSERT INTO public.arena_participants (match_id, user_id, team, seat)
  VALUES (p_match_id, p_user_id, v_team, v_seat);
END;
$$;

CREATE OR REPLACE FUNCTION public._arena_start_if_full(p_match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.arena_matches%ROWTYPE;
  v_count integer;
  v_questions uuid[];
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND OR v_match.status <> 'lobby' THEN
    RETURN;
  END IF;

  SELECT count(*) INTO v_count FROM public.arena_participants WHERE match_id = p_match_id;
  IF v_count < v_match.capacity THEN
    RETURN;
  END IF;

  SELECT array_agg(id) INTO v_questions FROM (
    SELECT id FROM public.arena_questions WHERE active ORDER BY random() LIMIT 10
  ) q;

  IF v_questions IS NULL OR array_length(v_questions, 1) < 5 THEN
    RAISE EXCEPTION 'Banque de questions insuffisante';
  END IF;

  UPDATE public.arena_matches
     SET status = 'live',
         question_ids = v_questions,
         current_index = 0,
         started_at = now(),
         question_started_at = now(),
         question_deadline_at = now() + interval '22 seconds',
         expires_at = now() + interval '45 minutes'
   WHERE id = p_match_id;

  INSERT INTO public.arena_events (match_id, kind, payload)
  VALUES (p_match_id, 'started', jsonb_build_object('players', v_count));
END;
$$;

CREATE OR REPLACE FUNCTION public._arena_state(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.arena_matches%ROWTYPE;
  v_question public.arena_questions%ROWTYPE;
  v_qid uuid;
  v_answered boolean := false;
  v_participants jsonb;
  v_me jsonb;
  v_correct integer;
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partie introuvable';
  END IF;

  IF v_match.visibility <> 'public'
     AND v_match.host_id <> v_uid
     AND NOT EXISTS (SELECT 1 FROM public.arena_participants WHERE match_id = p_match_id AND user_id = v_uid)
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Partie privée';
  END IF;

  IF array_length(v_match.question_ids, 1) IS NOT NULL
     AND v_match.current_index < array_length(v_match.question_ids, 1) THEN
    v_qid := v_match.question_ids[v_match.current_index + 1];
    SELECT * INTO v_question FROM public.arena_questions WHERE id = v_qid;
  END IF;

  IF v_qid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.arena_answers
      WHERE match_id = p_match_id AND question_id = v_qid AND user_id = v_uid
    ) INTO v_answered;
  END IF;

  IF v_answered OR v_match.status = 'completed' THEN
    v_correct := v_question.correct_index;
  ELSE
    v_correct := NULL;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'user_id', p.user_id,
    'username', coalesce(pr.username, 'Joueur'),
    'title', pr.title,
    'avatar_url', pr.avatar_url,
    'level', coalesce(pr.level, 1),
    'team', p.team,
    'seat', p.seat,
    'score', p.score,
    'total_response_ms', p.total_response_ms,
    'forfeited', p.forfeited_at IS NOT NULL,
    'is_you', p.user_id = v_uid,
    'answered_current', EXISTS (
      SELECT 1 FROM public.arena_answers a
      WHERE a.match_id = p.match_id AND a.question_id = v_qid AND a.user_id = p.user_id
    )
  ) ORDER BY p.seat), '[]'::jsonb)
  INTO v_participants
  FROM public.arena_participants p
  LEFT JOIN public.profiles pr ON pr.id = p.user_id
  WHERE p.match_id = p_match_id;

  SELECT jsonb_build_object(
    'score', coalesce(p.score, 0),
    'team', p.team,
    'seat', p.seat,
    'forfeited', p.forfeited_at IS NOT NULL,
    'answered_current', v_answered
  ) INTO v_me
  FROM public.arena_participants p
  WHERE p.match_id = p_match_id AND p.user_id = v_uid;

  RETURN jsonb_build_object(
    'match', jsonb_build_object(
      'id', v_match.id,
      'code', v_match.code,
      'mode', v_match.mode,
      'game', v_match.game,
      'status', v_match.status,
      'visibility', v_match.visibility,
      'stake_cp', v_match.stake_cp,
      'capacity', v_match.capacity,
      'host_id', v_match.host_id,
      'current_index', v_match.current_index,
      'question_count', coalesce(array_length(v_match.question_ids, 1), 0),
      'question_started_at', v_match.question_started_at,
      'question_deadline_at', v_match.question_deadline_at,
      'started_at', v_match.started_at,
      'ended_at', v_match.ended_at,
      'expires_at', v_match.expires_at,
      'result', v_match.result,
      'pot_cp', v_match.stake_cp * (SELECT count(*) FROM public.arena_participants WHERE match_id = v_match.id)
    ),
    'question', CASE WHEN v_qid IS NULL THEN NULL ELSE jsonb_build_object(
      'id', v_qid,
      'prompt', v_question.prompt,
      'options', v_question.options,
      'difficulty', v_question.difficulty,
      'category', v_question.category,
      'correct_index', v_correct
    ) END,
    'participants', v_participants,
    'me', v_me,
    'server_time', now()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_match_state(p_match_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public._arena_state(p_match_id);
$$;

-- ---------------------------------------------------------------------------
-- 5. Fin de partie et distribution
-- ---------------------------------------------------------------------------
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
  v_ranking jsonb;
  v_winner_ids jsonb := '[]'::jsonb;
  v_payouts jsonb := '{}'::jsonb;
  v_row record;
  v_rank integer;
  v_share bigint;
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
           result = jsonb_build_object('refunded', true, 'pot_cp', v_pot, 'payouts', v_payouts,
                                       'winner_ids', '[]'::jsonb, 'ranking', v_ranking)
     WHERE id = p_match_id;
    RETURN;
  END IF;

  IF v_match.mode = 'duel' THEN
    v_winner_ids := jsonb_build_array(v_ranking->0->>'user_id');
    v_payouts := jsonb_build_object(v_ranking->0->>'user_id', v_pot);
  ELSIF v_match.mode = 'ffa3' THEN
    v_winner_ids := jsonb_build_array(v_ranking->0->>'user_id');
    FOR i IN 0..least(2, jsonb_array_length(v_ranking) - 1) LOOP
      v_rank := i + 1;
      v_share := CASE v_rank WHEN 1 THEN floor(v_pot * 0.6) WHEN 2 THEN floor(v_pot * 0.3) ELSE v_pot - floor(v_pot * 0.6) - floor(v_pot * 0.3) END;
      v_payouts := jsonb_set(v_payouts, ARRAY[v_ranking->i->>'user_id'], to_jsonb(v_share));
    END LOOP;
    v_payouts := jsonb_set(v_payouts, ARRAY[v_ranking->0->>'user_id'],
      to_jsonb(v_pot - coalesce((SELECT sum(value::bigint) FROM jsonb_each_text(v_payouts) WHERE key <> (v_ranking->0->>'user_id')), 0)));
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
      v_share := CASE WHEN i = 0 THEN v_pot - (floor(v_pot / greatest(v_count, 1)) * (v_count - 1)) ELSE floor(v_pot / greatest(v_count, 1)) END;
      v_payouts := jsonb_set(v_payouts, ARRAY[v_winner_ids->>i], to_jsonb(v_share));
    END LOOP;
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
           'ranking', v_ranking,
           'winner_ids', v_winner_ids,
           'payouts', v_payouts
         )
   WHERE id = p_match_id;
END;
$$;

CREATE OR REPLACE FUNCTION public._arena_advance(p_match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_match public.arena_matches%ROWTYPE;
  v_active integer;
  v_answered integer;
  v_qid uuid;
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND OR v_match.status <> 'live' THEN
    RETURN;
  END IF;

  v_qid := v_match.question_ids[v_match.current_index + 1];

  SELECT count(*) INTO v_active FROM public.arena_participants
   WHERE match_id = p_match_id AND forfeited_at IS NULL;

  SELECT count(*) INTO v_answered FROM public.arena_answers
   WHERE match_id = p_match_id AND question_id = v_qid;

  IF v_active = 0 THEN
    UPDATE public.arena_matches SET status = 'settling' WHERE id = p_match_id;
    PERFORM public._arena_finish(p_match_id);
    RETURN;
  END IF;

  IF v_answered < v_active AND now() < v_match.question_deadline_at THEN
    RETURN;
  END IF;

  IF v_match.current_index + 1 >= array_length(v_match.question_ids, 1) THEN
    UPDATE public.arena_matches SET status = 'settling' WHERE id = p_match_id;
    PERFORM public._arena_finish(p_match_id);
  ELSE
    UPDATE public.arena_matches
       SET current_index = current_index + 1,
           question_started_at = now(),
           question_deadline_at = now() + interval '22 seconds'
     WHERE id = p_match_id;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. API publique de l'arène
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arena_create_match(
  p_mode text,
  p_stake_cp bigint DEFAULT 0,
  p_visibility text DEFAULT 'public'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_capacity smallint;
  v_stake bigint := greatest(coalesce(p_stake_cp, 0), 0);
  v_max bigint;
  v_code text;
  v_id uuid;
  v_open record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  v_capacity := public.arena_capacity(p_mode);
  IF v_capacity = 0 THEN
    RAISE EXCEPTION 'Mode inconnu';
  END IF;
  SELECT coalesce(valeur, 500) INTO v_max FROM public.config_economie WHERE cle = 'arena_stake_max';
  IF v_stake > coalesce(v_max, 500) THEN
    RAISE EXCEPTION 'Mise maximale dépassée';
  END IF;

  SELECT m.id, m.status INTO v_open
    FROM public.arena_participants p
    JOIN public.arena_matches m ON m.id = p.match_id
   WHERE p.user_id = v_uid
     AND m.status IN ('lobby', 'live')
     AND m.expires_at > now()
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Vous avez déjà une partie en cours' USING ERRCODE = 'P0001';
  END IF;

  LOOP
    v_code := public.arena_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.arena_matches WHERE code = v_code);
  END LOOP;

  INSERT INTO public.arena_matches (code, mode, stake_cp, capacity, host_id, visibility)
  VALUES (v_code, p_mode, v_stake, v_capacity, v_uid, CASE WHEN p_visibility = 'private' THEN 'private' ELSE 'public' END)
  RETURNING id INTO v_id;

  PERFORM public._arena_add_participant(v_id, v_uid);
  PERFORM public._arena_start_if_full(v_id);

  RETURN jsonb_build_object('match_id', v_id, 'code', v_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_join_match(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.arena_matches%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partie introuvable';
  END IF;
  IF v_match.status <> 'lobby' THEN
    RAISE EXCEPTION 'La partie a déjà commencé';
  END IF;
  PERFORM public._arena_add_participant(p_match_id, v_uid);
  PERFORM public._arena_start_if_full(p_match_id);
  RETURN public._arena_state(p_match_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_join_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT id INTO v_id FROM public.arena_matches
   WHERE upper(code) = upper(trim(p_code)) AND status = 'lobby' AND expires_at > now();
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Aucune partie ouverte avec ce code';
  END IF;
  RETURN public.arena_join_match(v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_quick_match(
  p_mode text,
  p_stake_cp bigint DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;

  SELECT m.id INTO v_match_id
    FROM public.arena_matches m
   WHERE m.mode = p_mode
     AND m.stake_cp = greatest(coalesce(p_stake_cp, 0), 0)
     AND m.status = 'lobby'
     AND m.visibility = 'public'
     AND m.host_id <> v_uid
     AND m.expires_at > now()
     AND (SELECT count(*) FROM public.arena_participants p WHERE p.match_id = m.id) < m.capacity
     AND NOT EXISTS (SELECT 1 FROM public.arena_participants p WHERE p.match_id = m.id AND p.user_id = v_uid)
   ORDER BY m.created_at ASC
   LIMIT 1
   FOR UPDATE SKIP LOCKED;

  IF v_match_id IS NOT NULL THEN
    PERFORM public._arena_add_participant(v_match_id, v_uid);
    PERFORM public._arena_start_if_full(v_match_id);
    RETURN jsonb_build_object('match_id', v_match_id, 'created', false);
  END IF;

  RETURN public.arena_create_match(p_mode, p_stake_cp, 'public') || jsonb_build_object('created', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_submit_answer(
  p_match_id uuid,
  p_question_id uuid,
  p_choice smallint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.arena_matches%ROWTYPE;
  v_correct smallint;
  v_ok boolean;
  v_ms integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_choice IS NULL OR p_choice < 0 OR p_choice > 3 THEN
    RAISE EXCEPTION 'Réponse invalide';
  END IF;

  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND OR v_match.status <> 'live' THEN
    RAISE EXCEPTION 'La partie n’est pas en cours';
  END IF;
  IF v_match.question_ids[v_match.current_index + 1] IS DISTINCT FROM p_question_id THEN
    RAISE EXCEPTION 'Question périmée';
  END IF;
  IF now() > v_match.question_deadline_at THEN
    PERFORM public._arena_advance(p_match_id);
    RAISE EXCEPTION 'Temps écoulé';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.arena_participants WHERE match_id = p_match_id AND user_id = v_uid AND forfeited_at IS NULL) THEN
    RAISE EXCEPTION 'Vous ne participez pas à cette partie';
  END IF;

  SELECT correct_index INTO v_correct FROM public.arena_questions WHERE id = p_question_id;
  v_ok := (p_choice = v_correct);
  v_ms := greatest(0, floor(extract(epoch FROM (now() - v_match.question_started_at)) * 1000)::integer);

  INSERT INTO public.arena_answers (match_id, question_id, user_id, choice, is_correct, response_ms)
  VALUES (p_match_id, p_question_id, v_uid, p_choice, v_ok, v_ms)
  ON CONFLICT (match_id, question_id, user_id) DO NOTHING;

  IF FOUND THEN
    UPDATE public.arena_participants
       SET score = score + CASE WHEN v_ok THEN 1 ELSE 0 END,
           total_response_ms = total_response_ms + v_ms,
           last_seen_at = now()
     WHERE match_id = p_match_id AND user_id = v_uid;
  END IF;

  PERFORM public._arena_advance(p_match_id);
  RETURN public._arena_state(p_match_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_tick(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.arena_matches%ROWTYPE;
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partie introuvable';
  END IF;
  IF v_uid IS NOT NULL THEN
    UPDATE public.arena_participants SET last_seen_at = now()
     WHERE match_id = p_match_id AND user_id = v_uid;
  END IF;

  IF v_match.status = 'lobby' AND v_match.expires_at < now() THEN
    PERFORM public.arena_cancel_match(p_match_id);
  ELSIF v_match.status = 'live' AND now() >= v_match.question_deadline_at THEN
    PERFORM public._arena_advance(p_match_id);
  ELSIF v_match.status = 'settling' THEN
    PERFORM public._arena_finish(p_match_id);
  END IF;

  RETURN public._arena_state(p_match_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_cancel_match(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.arena_matches%ROWTYPE;
  v_row record;
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partie introuvable';
  END IF;
  IF v_match.status = 'lobby' AND v_match.host_id <> v_uid AND v_match.expires_at >= now() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Seul l’hôte peut annuler cette partie';
  END IF;
  IF v_match.status IN ('completed', 'cancelled') THEN
    RETURN public._arena_state(p_match_id);
  END IF;

  FOR v_row IN SELECT * FROM public.arena_participants WHERE match_id = p_match_id LOOP
    IF v_match.stake_cp > 0 THEN
      PERFORM public.cp_credit(v_row.user_id, v_match.stake_cp, 'arena_refund', p_match_id::text,
        'arena:' || p_match_id || ':' || v_row.user_id || ':refund');
    END IF;
    PERFORM public.chifpam_notify(v_row.user_id, 'Partie annulée', 'Votre mise a été remboursée.', 'info', '/client/arena');
  END LOOP;

  UPDATE public.arena_matches
     SET status = 'cancelled', ended_at = now(),
         result = jsonb_build_object('refunded', true, 'cancelled', true)
   WHERE id = p_match_id;

  RETURN public._arena_state(p_match_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_forfeit(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_match public.arena_matches%ROWTYPE;
  v_active integer;
BEGIN
  SELECT * INTO v_match FROM public.arena_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Partie introuvable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.arena_participants WHERE match_id = p_match_id AND user_id = v_uid) THEN
    RAISE EXCEPTION 'Vous ne participez pas à cette partie';
  END IF;

  IF v_match.status = 'lobby' THEN
    IF v_match.host_id = v_uid THEN
      RETURN public.arena_cancel_match(p_match_id);
    END IF;
    IF v_match.stake_cp > 0 THEN
      PERFORM public.cp_credit(v_uid, v_match.stake_cp, 'arena_refund', p_match_id::text,
        'arena:' || p_match_id || ':' || v_uid || ':refund');
    END IF;
    DELETE FROM public.arena_participants WHERE match_id = p_match_id AND user_id = v_uid;
    RETURN public._arena_state(p_match_id);
  END IF;

  UPDATE public.arena_participants SET forfeited_at = now()
   WHERE match_id = p_match_id AND user_id = v_uid;

  SELECT count(*) INTO v_active FROM public.arena_participants
   WHERE match_id = p_match_id AND forfeited_at IS NULL;

  IF v_active <= 1 THEN
    UPDATE public.arena_matches SET status = 'settling' WHERE id = p_match_id;
    PERFORM public._arena_finish(p_match_id);
  ELSE
    PERFORM public._arena_advance(p_match_id);
  END IF;

  RETURN public._arena_state(p_match_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Listes, historique, classement
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arena_open_matches(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'code', m.code,
    'mode', m.mode,
    'stake_cp', m.stake_cp,
    'capacity', m.capacity,
    'players', (SELECT count(*) FROM public.arena_participants p WHERE p.match_id = m.id),
    'host', coalesce(pr.username, 'Joueur'),
    'host_id', m.host_id,
    'created_at', m.created_at
  ) ORDER BY m.created_at DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM public.arena_matches
     WHERE status = 'lobby' AND visibility = 'public' AND expires_at > now()
     ORDER BY created_at DESC
     LIMIT greatest(1, least(coalesce(p_limit, 20), 50))
  ) m
  LEFT JOIN public.profiles pr ON pr.id = m.host_id;
$$;

CREATE OR REPLACE FUNCTION public.arena_history(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id,
      'mode', m.mode,
      'status', m.status,
      'stake_cp', m.stake_cp,
      'created_at', m.created_at,
      'ended_at', m.ended_at,
      'my_score', p.score,
      'my_payout', coalesce((m.result->'payouts'->>v_uid::text)::bigint, 0),
      'won', (m.result->'winner_ids') ? v_uid::text,
      'ranking', m.result->'ranking'
    ) ORDER BY m.created_at DESC), '[]'::jsonb)
    FROM public.arena_participants p
    JOIN public.arena_matches m ON m.id = p.match_id
    WHERE p.user_id = v_uid AND m.status IN ('completed', 'cancelled')
    ORDER BY m.created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 20), 100))
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_leaderboard(p_limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH agg AS (
    SELECT p.user_id,
           count(*) AS matches,
           count(*) FILTER (WHERE (m.result->'winner_ids') ? p.user_id::text) AS wins,
           sum(p.score) AS points,
           sum(coalesce((m.result->'payouts'->>p.user_id::text)::bigint, 0)) AS earnings
      FROM public.arena_participants p
      JOIN public.arena_matches m ON m.id = p.match_id
     WHERE m.status = 'completed'
     GROUP BY p.user_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'user_id', a.user_id,
    'username', coalesce(pr.username, 'Joueur'),
    'avatar_url', pr.avatar_url,
    'level', coalesce(pr.level, 1),
    'matches', a.matches,
    'wins', a.wins,
    'points', a.points,
    'earnings', a.earnings,
    'win_rate', round((a.wins::numeric / greatest(a.matches, 1)) * 100, 1)
  ) ORDER BY a.wins DESC, a.points DESC, a.earnings DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM agg ORDER BY wins DESC, points DESC, earnings DESC
    LIMIT greatest(1, least(coalesce(p_limit, 20), 100))
  ) a
  LEFT JOIN public.profiles pr ON pr.id = a.user_id;
$$;

CREATE OR REPLACE FUNCTION public.arena_my_open_match()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('match_id', m.id, 'code', m.code, 'status', m.status)
  FROM public.arena_participants p
  JOIN public.arena_matches m ON m.id = p.match_id
  WHERE p.user_id = auth.uid()
    AND m.status IN ('lobby', 'live')
    AND m.expires_at > now()
  ORDER BY m.created_at DESC
  LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- 8. Défis directs et équipes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arena_send_challenge(
  p_opponent uuid,
  p_mode text DEFAULT 'duel',
  p_stake_cp bigint DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR p_opponent IS NULL OR p_opponent = v_uid THEN
    RAISE EXCEPTION 'Défi invalide';
  END IF;
  IF public.arena_capacity(p_mode) = 0 THEN
    RAISE EXCEPTION 'Mode inconnu';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_opponent) THEN
    RAISE EXCEPTION 'Joueur introuvable';
  END IF;

  INSERT INTO public.arena_challenges (challenger_id, opponent_id, mode, stake_cp)
  VALUES (v_uid, p_opponent, p_mode, greatest(coalesce(p_stake_cp, 0), 0))
  RETURNING id INTO v_id;

  PERFORM public.chifpam_notify(p_opponent, 'Nouveau défi', 'Un joueur vous défie dans l’Arène.', 'info', '/client/arena');
  RETURN jsonb_build_object('challenge_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_respond_challenge(
  p_challenge_id uuid,
  p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ch public.arena_challenges%ROWTYPE;
  v_code text;
  v_id uuid;
BEGIN
  SELECT * INTO v_ch FROM public.arena_challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND OR v_ch.opponent_id <> v_uid THEN
    RAISE EXCEPTION 'Défi introuvable';
  END IF;
  IF v_ch.status <> 'pending' THEN
    RAISE EXCEPTION 'Défi déjà traité';
  END IF;
  IF v_ch.expires_at < now() THEN
    UPDATE public.arena_challenges SET status = 'expired' WHERE id = p_challenge_id;
    RAISE EXCEPTION 'Défi expiré';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.arena_challenges SET status = 'declined' WHERE id = p_challenge_id;
    RETURN jsonb_build_object('status', 'declined');
  END IF;

  LOOP
    v_code := public.arena_code();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.arena_matches WHERE code = v_code);
  END LOOP;

  INSERT INTO public.arena_matches (code, mode, stake_cp, capacity, host_id, visibility)
  VALUES (v_code, v_ch.mode, v_ch.stake_cp, public.arena_capacity(v_ch.mode), v_ch.challenger_id, 'private')
  RETURNING id INTO v_id;

  PERFORM public._arena_add_participant(v_id, v_ch.challenger_id);
  PERFORM public._arena_add_participant(v_id, v_uid);
  PERFORM public._arena_start_if_full(v_id);

  UPDATE public.arena_challenges SET status = 'accepted', match_id = v_id WHERE id = p_challenge_id;
  PERFORM public.chifpam_notify(v_ch.challenger_id, 'Défi accepté', 'Votre défi est accepté. La partie commence.', 'success', '/client/arena/' || v_id);

  RETURN jsonb_build_object('status', 'accepted', 'match_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_pending_challenges()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'direction', CASE WHEN c.opponent_id = auth.uid() THEN 'incoming' ELSE 'outgoing' END,
    'mode', c.mode,
    'stake_cp', c.stake_cp,
    'created_at', c.created_at,
    'expires_at', c.expires_at,
    'other_id', CASE WHEN c.opponent_id = auth.uid() THEN c.challenger_id ELSE c.opponent_id END,
    'other_name', coalesce(pr.username, 'Joueur')
  ) ORDER BY c.created_at DESC), '[]'::jsonb)
  FROM public.arena_challenges c
  LEFT JOIN public.profiles pr ON pr.id = CASE WHEN c.opponent_id = auth.uid() THEN c.challenger_id ELSE c.opponent_id END
  WHERE c.status = 'pending' AND c.expires_at > now()
    AND (c.opponent_id = auth.uid() OR c.challenger_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.arena_team_create(p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := trim(coalesce(p_name, ''));
  v_slug text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF length(v_name) < 3 OR length(v_name) > 30 THEN
    RAISE EXCEPTION 'Nom d’équipe invalide (3 à 30 caractères)';
  END IF;
  v_slug := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(md5(random()::text), 1, 4);
  INSERT INTO public.arena_teams (name, slug, owner_id) VALUES (v_name, v_slug, v_uid) RETURNING id INTO v_id;
  INSERT INTO public.arena_team_members (team_id, user_id, role) VALUES (v_id, v_uid, 'owner');
  RETURN jsonb_build_object('team_id', v_id, 'slug', v_slug);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_team_join(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.arena_teams WHERE id = p_team_id) THEN
    RAISE EXCEPTION 'Équipe introuvable';
  END IF;
  SELECT count(*) INTO v_count FROM public.arena_team_members WHERE team_id = p_team_id;
  IF v_count >= 8 THEN
    RAISE EXCEPTION 'Équipe complète (8 joueurs)';
  END IF;
  INSERT INTO public.arena_team_members (team_id, user_id) VALUES (p_team_id, v_uid)
  ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('joined', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_team_leave(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.arena_team_members WHERE team_id = p_team_id AND user_id = auth.uid();
  RETURN jsonb_build_object('left', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.arena_team_list()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'name', t.name,
    'slug', t.slug,
    'color', t.color,
    'owner_id', t.owner_id,
    'members', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'username', coalesce(pr.username, 'Joueur'),
        'role', m.role
      ) ORDER BY m.joined_at), '[]'::jsonb)
      FROM public.arena_team_members m
      LEFT JOIN public.profiles pr ON pr.id = m.user_id
      WHERE m.team_id = t.id
    )
  ) ORDER BY t.created_at DESC), '[]'::jsonb)
  FROM public.arena_teams t;
$$;

-- ---------------------------------------------------------------------------
-- 9. Droits
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.arena_create_match(text, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_join_match(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_join_code(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_quick_match(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_submit_answer(uuid, uuid, smallint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_tick(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_cancel_match(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_forfeit(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_match_state(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_open_matches(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_history(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_leaderboard(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_my_open_match() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_send_challenge(uuid, text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_respond_challenge(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_pending_challenges() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_team_create(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_team_join(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_team_leave(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arena_team_list() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._arena_state(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._arena_finish(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._arena_advance(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._arena_add_participant(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._arena_start_if_full(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.arena_create_match(text, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_join_match(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_join_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_quick_match(text, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_submit_answer(uuid, uuid, smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_tick(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_cancel_match(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_forfeit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_match_state(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_open_matches(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_history(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_leaderboard(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_my_open_match() TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_send_challenge(uuid, text, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_respond_challenge(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_pending_challenges() TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_team_create(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_team_join(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_team_leave(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arena_team_list() TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Realtime (facultatif, tolérant aux doublons)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.arena_matches;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.arena_participants;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- 11. Banque de questions (60)
-- ---------------------------------------------------------------------------
INSERT INTO public.arena_questions (prompt, options, correct_index, difficulty, category) VALUES
('Quelle est la capitale d’Haïti ?', '["Port-au-Prince","Cap-Haïtien","Jacmel","Les Cayes"]', 0, 'facile', 'haiti'),
('Combien de joueurs compte une équipe de football sur le terrain ?', '["9","10","11","12"]', 2, 'facile', 'football'),
('Quel pays a remporté la Coupe du Monde 2022 ?', '["France","Argentine","Brésil","Maroc"]', 1, 'facile', 'football'),
('Combien de côtés possède un hexagone ?', '["5","6","7","8"]', 1, 'facile', 'maths'),
('Quelle est la monnaie officielle d’Haïti ?', '["Le gourde","Le peso","Le franc","Le dollar"]', 0, 'facile', 'haiti'),
('Combien de continents compte la Terre ?', '["5","6","7","8"]', 2, 'facile', 'geographie'),
('Quelle planète est la plus proche du Soleil ?', '["Vénus","Mercure","Mars","Terre"]', 1, 'facile', 'sciences'),
('Combien de minutes y a-t-il dans une heure ?', '["30","45","60","90"]', 2, 'facile', 'maths'),
('Quel est le plus grand océan du monde ?', '["Atlantique","Indien","Pacifique","Arctique"]', 2, 'facile', 'geographie'),
('Quelle langue est officielle en Haïti avec le français ?', '["L’espagnol","Le créole haïtien","L’anglais","Le portugais"]', 1, 'facile', 'haiti'),
('Quelle est la capitale de la France ?', '["Lyon","Marseille","Paris","Bordeaux"]', 2, 'facile', 'geographie'),
('Combien de joueurs compte une équipe de basket sur le terrain ?', '["4","5","6","7"]', 1, 'facile', 'sport'),
('Quelle application est connue pour ses vidéos courtes ?', '["TikTok","Excel","Photoshop","Spotify"]', 0, 'facile', 'gaming'),
('Combien de secondes y a-t-il dans une minute ?', '["30","45","60","100"]', 2, 'facile', 'maths'),
('Quelle est la couleur traditionnelle du maillot du Brésil ?', '["Bleu","Jaune","Rouge","Blanc"]', 1, 'facile', 'football'),
('Quel est le nom du joueur qui garde les buts ?', '["L’attaquant","Le gardien","Le défenseur","Le milieu"]', 1, 'facile', 'football'),
('Quelle est la capitale du Japon ?', '["Osaka","Tokyo","Kyoto","Séoul"]', 1, 'moyen', 'geographie'),
('Qui a écrit « Les Misérables » ?', '["Émile Zola","Victor Hugo","Molière","Albert Camus"]', 1, 'moyen', 'culture'),
('Quel est le plus long fleuve d’Afrique ?', '["Le Congo","Le Niger","Le Nil","Le Zambèze"]', 2, 'moyen', 'geographie'),
('Quelle est la formule chimique de l’eau ?', '["CO2","H2O","O2","NaCl"]', 1, 'moyen', 'sciences'),
('Quel pays a remporté le plus de Coupes du Monde ?', '["Allemagne","Italie","Brésil","Argentine"]', 2, 'moyen', 'football'),
('Quel club a remporté le plus de Ligues des Champions ?', '["Barcelone","Real Madrid","Bayern Munich","Milan AC"]', 1, 'moyen', 'football'),
('Combien de points vaut un essai au rugby ?', '["3","4","5","7"]', 2, 'moyen', 'sport'),
('Quelle est la capitale de l’Espagne ?', '["Barcelone","Madrid","Séville","Valence"]', 1, 'moyen', 'geographie'),
('Quel est le plus grand désert chaud du monde ?', '["Gobi","Sahara","Kalahari","Atacama"]', 1, 'moyen', 'geographie'),
('Qui a peint la Joconde ?', '["Michel-Ange","Léonard de Vinci","Raphaël","Picasso"]', 1, 'moyen', 'culture'),
('Quelle est la vitesse approximative de la lumière ?', '["300 000 km/s","30 000 km/s","3 000 km/s","300 km/s"]', 0, 'moyen', 'sciences'),
('Combien de cordes possède une guitare classique ?', '["4","5","6","7"]', 2, 'moyen', 'culture'),
('Quel est le symbole chimique de l’or ?', '["Ag","Au","Fe","Cu"]', 1, 'moyen', 'sciences'),
('Quelle est la capitale du Canada ?', '["Toronto","Montréal","Ottawa","Vancouver"]', 2, 'moyen', 'geographie'),
('Combien de joueurs compte une équipe de volley sur le terrain ?', '["5","6","7","8"]', 1, 'moyen', 'sport'),
('Quel est le plus grand pays du monde par superficie ?', '["Canada","Chine","Russie","États-Unis"]', 2, 'moyen', 'geographie'),
('Quelle est la capitale de la République dominicaine ?', '["Santiago","Saint-Domingue","La Romana","Puerto Plata"]', 1, 'moyen', 'geographie'),
('Quelle planète est surnommée la planète rouge ?', '["Jupiter","Mars","Vénus","Saturne"]', 1, 'moyen', 'sciences'),
('Combien de faces possède un cube ?', '["4","6","8","12"]', 1, 'moyen', 'maths'),
('Quel métal est le meilleur conducteur d’électricité ?', '["Le cuivre","L’argent","L’or","Le fer"]', 1, 'moyen', 'sciences'),
('Quelle est la capitale de l’Italie ?', '["Milan","Rome","Naples","Turin"]', 1, 'moyen', 'geographie'),
('Quel joueur a remporté le plus de Ballons d’Or ?', '["Cristiano Ronaldo","Lionel Messi","Pelé","Zidane"]', 1, 'moyen', 'football'),
('Combien de temps dure un match de football réglementaire ?', '["60 minutes","80 minutes","90 minutes","100 minutes"]', 2, 'moyen', 'football'),
('Quelle est la capitale de l’Australie ?', '["Sydney","Melbourne","Canberra","Perth"]', 2, 'difficile', 'geographie'),
('Quelle est la formule de l’aire d’un cercle ?', '["2πr","πr²","πd","r²"]', 1, 'difficile', 'maths'),
('Quel est le plus petit pays du monde ?', '["Monaco","Vatican","Saint-Marin","Malte"]', 1, 'difficile', 'geographie'),
('En quelle année est tombé le mur de Berlin ?', '["1985","1989","1991","1993"]', 1, 'difficile', 'histoire'),
('Qui a découvert la pénicilline ?', '["Louis Pasteur","Alexander Fleming","Marie Curie","Robert Koch"]', 1, 'difficile', 'sciences'),
('Quelle est la monnaie du Japon ?', '["Le yuan","Le won","Le yen","Le baht"]', 2, 'difficile', 'geographie'),
('Combien de bits contient un octet ?', '["4","8","16","32"]', 1, 'difficile', 'gaming'),
('Quel langage a été créé par Guido van Rossum ?', '["Java","Python","Ruby","C++"]', 1, 'difficile', 'gaming'),
('Quelle est la capitale de la Suisse ?', '["Zurich","Genève","Berne","Bâle"]', 2, 'difficile', 'geographie'),
('Quel est le plus haut sommet du monde ?', '["K2","Everest","Mont Blanc","Kilimandjaro"]', 1, 'difficile', 'geographie'),
('Quelle est la valeur de π arrondie à deux décimales ?', '["3,12","3,14","3,16","3,18"]', 1, 'difficile', 'maths'),
('Quel organe pompe le sang dans le corps ?', '["Le foie","Le cœur","Les poumons","Les reins"]', 1, 'difficile', 'sciences'),
('Quelle est la date de l’indépendance d’Haïti ?', '["1er janvier 1804","14 juillet 1789","1er janvier 1801","4 juillet 1776"]', 0, 'difficile', 'haiti'),
('Qui a proclamé l’indépendance d’Haïti en 1804 ?', '["Toussaint Louverture","Jean-Jacques Dessalines","Henri Christophe","Alexandre Pétion"]', 1, 'difficile', 'haiti'),
('Quelle est la capitale de la Jamaïque ?', '["Kingston","Montego Bay","Port-au-Prince","Saint-Domingue"]', 0, 'difficile', 'geographie'),
('Combien de joueurs compte une équipe de football américain sur le terrain ?', '["9","10","11","12"]', 2, 'difficile', 'sport'),
('Quel est le nom du premier satellite artificiel ?', '["Apollo 1","Spoutnik 1","Vostok 1","Explorer 1"]', 1, 'difficile', 'sciences'),
('Quelle est la capitale de la Grèce ?', '["Athènes","Thessalonique","Sparte","Corinthe"]', 0, 'difficile', 'geographie'),
('Quel est le plus grand organe du corps humain ?', '["Le foie","La peau","Les poumons","L’intestin"]', 1, 'difficile', 'sciences'),
('Combien de pays compte l’Union européenne en 2024 ?', '["25","27","28","30"]', 1, 'difficile', 'histoire'),
('Qui a créé Facebook ?', '["Elon Musk","Mark Zuckerberg","Bill Gates","Steve Jobs"]', 1, 'difficile', 'gaming'),
('En quelle année a débuté la Révolution française ?', '["1789","1799","1804","1776"]', 0, 'difficile', 'histoire'),
('Quel est le symbole chimique du fer ?', '["Fe","Fr","F","Ir"]', 0, 'difficile', 'sciences'),
('Combien de zéros contient un milliard ?', '["6","9","12","15"]', 1, 'difficile', 'maths'),
('Quelle est la capitale de la Chine ?', '["Shanghai","Pékin","Hong Kong","Canton"]', 1, 'difficile', 'geographie')
ON CONFLICT (prompt) DO NOTHING;

COMMIT;
