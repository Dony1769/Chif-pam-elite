-- ChifPam Arcade 2.0 — circuit, missions quotidiennes, classement hebdomadaire.
-- Aucun CP n'est créé ici : les runs sont des lectures des résultats existants,
-- les missions ne donnent que de l'XP.

BEGIN;

CREATE TABLE IF NOT EXISTS public.cp_arcade_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game text NOT NULL,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('cp_result', 'crash', 'glass', 'manual')),
  external_id text NOT NULL UNIQUE,
  stake_cp bigint NOT NULL DEFAULT 0 CHECK (stake_cp >= 0),
  payout_cp bigint NOT NULL DEFAULT 0 CHECK (payout_cp >= 0),
  net_cp bigint NOT NULL DEFAULT 0,
  multiplier numeric NOT NULL DEFAULT 0,
  circuit_points integer NOT NULL DEFAULT 0 CHECK (circuit_points >= 0),
  table_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cp_arcade_runs_user_day_idx
  ON public.cp_arcade_runs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cp_arcade_runs_week_idx
  ON public.cp_arcade_runs (created_at DESC, circuit_points DESC);

ALTER TABLE public.cp_arcade_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cp_arcade_runs_select_own" ON public.cp_arcade_runs;
CREATE POLICY "cp_arcade_runs_select_own" ON public.cp_arcade_runs
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.cp_arcade_runs FROM PUBLIC, anon;
GRANT SELECT ON public.cp_arcade_runs TO authenticated;

CREATE TABLE IF NOT EXISTS public.cp_arcade_mission_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mission_key text NOT NULL,
  day date NOT NULL DEFAULT current_date,
  xp_awarded integer NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, mission_key, day)
);

ALTER TABLE public.cp_arcade_mission_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cp_arcade_claims_select_own" ON public.cp_arcade_mission_claims;
CREATE POLICY "cp_arcade_claims_select_own" ON public.cp_arcade_mission_claims
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.cp_arcade_mission_claims FROM PUBLIC, anon;
GRANT SELECT ON public.cp_arcade_mission_claims TO authenticated;

CREATE TABLE IF NOT EXISTS public.cp_arcade_streaks (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_streak integer NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  best_streak integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  last_claim_day date,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cp_arcade_streaks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cp_arcade_streaks_select_own" ON public.cp_arcade_streaks;
CREATE POLICY "cp_arcade_streaks_select_own" ON public.cp_arcade_streaks
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.cp_arcade_streaks FROM PUBLIC, anon;
GRANT SELECT ON public.cp_arcade_streaks TO authenticated;

CREATE OR REPLACE FUNCTION public._cp_arcade_circuit_points(p_stake bigint, p_payout bigint)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT greatest(1, floor(greatest(0, p_stake)::numeric / 10)::integer)
       + CASE WHEN p_payout > p_stake THEN 10 ELSE 0 END
       + CASE WHEN p_stake > 0 AND p_payout >= p_stake * 2 THEN 10 ELSE 0 END;
$$;

CREATE OR REPLACE FUNCTION public._cp_arcade_capture(
  p_user uuid,
  p_game text,
  p_source text,
  p_external text,
  p_stake bigint,
  p_payout bigint,
  p_multiplier numeric,
  p_table_code text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user IS NULL OR p_external IS NULL THEN RETURN; END IF;
  INSERT INTO public.cp_arcade_runs (
    user_id, game, source, external_id, stake_cp, payout_cp, net_cp, multiplier, circuit_points, table_code
  ) VALUES (
    p_user,
    coalesce(nullif(p_game, ''), 'arcade'),
    p_source,
    p_external,
    greatest(0, coalesce(p_stake, 0)),
    greatest(0, coalesce(p_payout, 0)),
    coalesce(p_payout, 0) - coalesce(p_stake, 0),
    greatest(0, coalesce(p_multiplier, 0)),
    public._cp_arcade_circuit_points(coalesce(p_stake, 0), coalesce(p_payout, 0)),
    p_table_code
  ) ON CONFLICT (external_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_arcade_capture_cp_result()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ticket public.cp_game_tickets%ROWTYPE;
  v_mult numeric;
BEGIN
  SELECT * INTO v_ticket FROM public.cp_game_tickets WHERE id = NEW.ticket_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_mult := coalesce((NEW.detail->>'multiplier')::numeric, 0);
  IF v_mult = 0 AND v_ticket.stake_cp > 0 THEN
    v_mult := round(NEW.payout_cp::numeric / v_ticket.stake_cp, 2);
  END IF;
  PERFORM public._cp_arcade_capture(
    v_ticket.user_id,
    NEW.game,
    'cp_result',
    'ticket:' || NEW.ticket_id::text,
    v_ticket.stake_cp,
    NEW.payout_cp,
    v_mult,
    NULL
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cp_arcade_capture_cp_result ON public.cp_game_results;
CREATE TRIGGER cp_arcade_capture_cp_result
  AFTER INSERT ON public.cp_game_results
  FOR EACH ROW EXECUTE FUNCTION public.cp_arcade_capture_cp_result();

CREATE OR REPLACE FUNCTION public.cp_arcade_capture_crash()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payout bigint;
  v_mult numeric;
BEGIN
  IF NEW.status NOT IN ('won', 'collected', 'crashed', 'lost') THEN RETURN NEW; END IF;
  v_payout := greatest(0, floor(coalesce(NEW.win_amount, 0))::bigint);
  v_mult := coalesce(NEW.multiplier_collected, NEW.crash_point, 0);
  PERFORM public._cp_arcade_capture(
    NEW.user_id,
    'crash',
    'crash',
    'crash:' || NEW.id::text,
    greatest(0, floor(coalesce(NEW.bet_amount, 0))::bigint),
    v_payout,
    v_mult,
    NULL
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cp_arcade_capture_crash ON public.crash_games;
CREATE TRIGGER cp_arcade_capture_crash
  AFTER UPDATE OF status ON public.crash_games
  FOR EACH ROW EXECUTE FUNCTION public.cp_arcade_capture_crash();

CREATE OR REPLACE FUNCTION public.cp_arcade_mission_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := current_date;
  v_play integer;
  v_wins integer;
  v_games integer;
  v_high integer;
  v_streak public.cp_arcade_streaks%ROWTYPE;
  v_week integer;
  v_claims jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;

  SELECT count(*) INTO v_play FROM public.cp_arcade_runs WHERE user_id = v_uid AND created_at::date = v_today;
  SELECT count(*) INTO v_wins FROM public.cp_arcade_runs WHERE user_id = v_uid AND created_at::date = v_today AND payout_cp > stake_cp;
  SELECT count(DISTINCT game) INTO v_games FROM public.cp_arcade_runs WHERE user_id = v_uid AND created_at::date = v_today;
  SELECT count(*) INTO v_high FROM public.cp_arcade_runs WHERE user_id = v_uid AND created_at::date = v_today AND stake_cp >= 250;
  SELECT coalesce(sum(circuit_points), 0) INTO v_week FROM public.cp_arcade_runs WHERE user_id = v_uid AND created_at >= now() - interval '7 days';

  SELECT * INTO v_streak FROM public.cp_arcade_streaks WHERE user_id = v_uid;
  SELECT coalesce(jsonb_object_agg(mission_key, true), '{}'::jsonb) INTO v_claims
    FROM public.cp_arcade_mission_claims WHERE user_id = v_uid AND day = v_today;

  RETURN jsonb_build_object(
    'day', v_today,
    'streak', coalesce(v_streak.current_streak, 0),
    'best_streak', coalesce(v_streak.best_streak, 0),
    'week_circuit', v_week,
    'missions', jsonb_build_array(
      jsonb_build_object('key','play_3','title','Jouer 3 manches','target',3,'progress',v_play,'reward_xp',60,'claimed',coalesce((v_claims->>'play_3')::boolean,false)),
      jsonb_build_object('key','win_2','title','Gagner 2 manches','target',2,'progress',v_wins,'reward_xp',80,'claimed',coalesce((v_claims->>'win_2')::boolean,false)),
      jsonb_build_object('key','explore_3','title','Essayer 3 jeux','target',3,'progress',v_games,'reward_xp',70,'claimed',coalesce((v_claims->>'explore_3')::boolean,false)),
      jsonb_build_object('key','high_250','title','Miser 250 CP une fois','target',1,'progress',v_high,'reward_xp',90,'claimed',coalesce((v_claims->>'high_250')::boolean,false))
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_arcade_claim_mission(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status jsonb;
  v_mission jsonb;
  v_progress integer;
  v_target integer;
  v_reward integer;
  v_claimed boolean;
  v_streak public.cp_arcade_streaks%ROWTYPE;
  v_new_streak integer;
  v_bonus integer;
  v_total integer;
  v_xp bigint;
  v_level integer;
  v_new_level integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentification requise'; END IF;
  IF p_key NOT IN ('play_3','win_2','explore_3','high_250') THEN RAISE EXCEPTION 'Mission inconnue'; END IF;

  v_status := public.cp_arcade_mission_status();
  SELECT value INTO v_mission FROM jsonb_array_elements(v_status->'missions') WHERE value->>'key' = p_key;
  IF v_mission IS NULL THEN RAISE EXCEPTION 'Mission inconnue'; END IF;
  v_progress := (v_mission->>'progress')::integer;
  v_target := (v_mission->>'target')::integer;
  v_reward := (v_mission->>'reward_xp')::integer;
  v_claimed := coalesce((v_mission->>'claimed')::boolean, false);
  IF v_claimed THEN RAISE EXCEPTION 'Mission déjà réclamée aujourd’hui'; END IF;
  IF v_progress < v_target THEN RAISE EXCEPTION 'Mission pas encore terminée'; END IF;

  INSERT INTO public.cp_arcade_mission_claims (user_id, mission_key, day, xp_awarded)
  VALUES (v_uid, p_key, current_date, v_reward)
  ON CONFLICT (user_id, mission_key, day) DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mission déjà réclamée aujourd’hui'; END IF;

  SELECT * INTO v_streak FROM public.cp_arcade_streaks WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    v_new_streak := 1;
  ELSIF v_streak.last_claim_day = current_date THEN
    v_new_streak := greatest(1, v_streak.current_streak);
  ELSIF v_streak.last_claim_day = current_date - 1 THEN
    v_new_streak := greatest(1, v_streak.current_streak) + 1;
  ELSE
    v_new_streak := 1;
  END IF;
  v_bonus := least(25, greatest(0, v_new_streak - 1) * 5);
  v_total := v_reward + v_bonus;

  INSERT INTO public.cp_arcade_streaks (user_id, current_streak, best_streak, last_claim_day, updated_at)
  VALUES (v_uid, v_new_streak, v_new_streak, current_date, now())
  ON CONFLICT (user_id) DO UPDATE
    SET current_streak = v_new_streak,
        best_streak = greatest(public.cp_arcade_streaks.best_streak, v_new_streak),
        last_claim_day = current_date,
        updated_at = now();

  SELECT coalesce(xp, 0), greatest(1, coalesce(level, 1)) INTO v_xp, v_level FROM public.profiles WHERE id = v_uid FOR UPDATE;
  UPDATE public.profiles SET xp = v_xp + v_total WHERE id = v_uid;
  v_new_level := greatest(1, floor(sqrt((v_xp + v_total)::numeric / 1000))::integer + 1);
  UPDATE public.profiles SET level = v_new_level WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'key', p_key,
    'xp_awarded', v_total,
    'streak', v_new_streak,
    'level', v_new_level,
    'leveled_up', v_new_level > v_level
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_arcade_leaderboard(p_limit integer DEFAULT 10)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'rank', row_number,
      'username', username,
      'avatar_url', avatar_url,
      'level', level,
      'circuit_points', circuit_points,
      'rounds', rounds,
      'wins', wins,
      'net_cp', net_cp
    ) ORDER BY row_number)
    FROM (
      SELECT row_number() OVER (ORDER BY sum(r.circuit_points) DESC, sum(r.net_cp) DESC) AS row_number,
             p.username,
             p.avatar_url,
             p.level,
             sum(r.circuit_points)::integer AS circuit_points,
             count(*)::integer AS rounds,
             count(*) FILTER (WHERE r.payout_cp > r.stake_cp)::integer AS wins,
             sum(r.net_cp)::bigint AS net_cp
        FROM public.cp_arcade_runs r
        JOIN public.profiles p ON p.id = r.user_id
       WHERE r.created_at >= now() - interval '7 days'
       GROUP BY p.id, p.username, p.avatar_url, p.level
       ORDER BY circuit_points DESC, net_cp DESC
       LIMIT v_limit
    ) ranked
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public._cp_arcade_capture(uuid, text, text, text, bigint, bigint, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_arcade_capture_cp_result() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_arcade_capture_crash() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_arcade_mission_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_arcade_claim_mission(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_arcade_leaderboard(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cp_arcade_mission_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_arcade_claim_mission(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_arcade_leaderboard(integer) TO authenticated;

COMMIT;
