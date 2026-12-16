-- ChifPam — tables de jeu amicales
-- Date: 2026-12-31
--
-- Une table rassemble 1 à 6 joueurs autour d'un jeu. La table ne prend
-- aucune mise et ne distribue aucun CP : elle classe les joueurs sur la
-- variation nette de leur solde pendant la session, puis attribue de l'XP.
-- L'objectif est de donner à tous les jeux un vrai cadre social (sièges,
-- code d'invitation, classement) sans créer de risque économique.

BEGIN;

CREATE TABLE IF NOT EXISTS public.cp_game_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  game text NOT NULL,
  host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'solo' CHECK (mode IN ('solo', 'duel', 'ffa3', 'team')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'live', 'finished', 'cancelled')),
  max_players smallint NOT NULL DEFAULT 4 CHECK (max_players BETWEEN 1 AND 6),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.cp_game_table_seats (
  table_id uuid NOT NULL REFERENCES public.cp_game_tables(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seat_no smallint NOT NULL,
  start_balance_cp bigint NOT NULL DEFAULT 0,
  score bigint NOT NULL DEFAULT 0,
  rank smallint,
  xp_awarded integer NOT NULL DEFAULT 0,
  joined_at timestamptz NOT NULL DEFAULT now(),
  reported_at timestamptz,
  PRIMARY KEY (table_id, user_id),
  UNIQUE (table_id, seat_no)
);

CREATE INDEX IF NOT EXISTS idx_cp_game_tables_status_created
  ON public.cp_game_tables(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cp_game_tables_host
  ON public.cp_game_tables(host_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cp_game_table_seats_user
  ON public.cp_game_table_seats(user_id, joined_at DESC);

ALTER TABLE public.cp_game_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_game_table_seats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cp_game_tables_read ON public.cp_game_tables;
CREATE POLICY cp_game_tables_read ON public.cp_game_tables
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS cp_game_table_seats_read ON public.cp_game_table_seats;
CREATE POLICY cp_game_table_seats_read ON public.cp_game_table_seats
  FOR SELECT TO authenticated USING (true);

REVOKE ALL ON TABLE public.cp_game_tables FROM anon, authenticated;
REVOKE ALL ON TABLE public.cp_game_table_seats FROM anon, authenticated;
GRANT SELECT ON TABLE public.cp_game_tables TO authenticated;
GRANT SELECT ON TABLE public.cp_game_table_seats TO authenticated;

-- ---------------------------------------------------------------------------
-- Charge utile commune : table + sièges + score live.
-- Le score live est la variation nette de CP depuis l'arrivée à la table.
-- Une fois la table clôturée, le score figé est renvoyé.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._cp_table_payload(p_table_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'table', to_jsonb(t),
    'seats', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', s.user_id,
          'seat_no', s.seat_no,
          'username', coalesce(p.username, 'Player'),
          'avatar_url', p.avatar_url,
          'score', CASE
            WHEN t.status = 'finished' THEN s.score
            ELSE greatest(0, coalesce(p.jetons_cp, 0) - s.start_balance_cp)
          END,
          'rank', s.rank,
          'xp_awarded', s.xp_awarded,
          'joined_at', s.joined_at,
          'is_host', s.user_id = t.host_id
        )
        ORDER BY s.seat_no
      )
      FROM public.cp_game_table_seats s
      JOIN public.profiles p ON p.id = s.user_id
      WHERE s.table_id = t.id
    ), '[]'::jsonb)
  )
  FROM public.cp_game_tables t
  WHERE t.id = p_table_id;
$$;

REVOKE ALL ON FUNCTION public._cp_table_payload(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Création / adhésion
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cp_table_create(
  p_game text,
  p_mode text DEFAULT 'solo',
  p_max_players integer DEFAULT 4
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mode text := coalesce(p_mode, 'solo');
  v_max smallint := greatest(1, least(coalesce(p_max_players, 4), 6));
  v_recent integer;
  v_code text;
  v_id uuid;
  v_balance bigint;
  v_try integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_game IS NULL OR p_game !~ '^[a-z0-9_-]{2,32}$' THEN
    RAISE EXCEPTION 'Jeu invalide';
  END IF;
  IF v_mode NOT IN ('solo', 'duel', 'ffa3', 'team') THEN
    RAISE EXCEPTION 'Mode de table invalide';
  END IF;
  IF v_mode = 'duel' AND v_max < 2 THEN
    RAISE EXCEPTION 'Un duel demande au moins deux sièges';
  END IF;
  IF v_mode = 'ffa3' AND v_max < 3 THEN
    RAISE EXCEPTION 'Un triangle demande au moins trois sièges';
  END IF;

  UPDATE public.cp_game_tables
     SET status = 'cancelled', finished_at = now()
   WHERE host_id = v_uid
     AND status IN ('open', 'live')
     AND created_at < now() - interval '6 hours';

  SELECT count(*) INTO v_recent
    FROM public.cp_game_tables
   WHERE host_id = v_uid
     AND status IN ('open', 'live')
     AND created_at > now() - interval '10 minutes';
  IF v_recent >= 5 THEN
    RAISE EXCEPTION 'Trop de tables ouvertes. Fermez-en une avant d’en créer une autre.';
  END IF;

  LOOP
    v_try := v_try + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.cp_game_tables WHERE code = v_code);
    IF v_try >= 8 THEN
      RAISE EXCEPTION 'Impossible de générer un code de table';
    END IF;
  END LOOP;

  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;
  IF v_balance IS NULL THEN
    RAISE EXCEPTION 'Profil introuvable';
  END IF;

  INSERT INTO public.cp_game_tables (code, game, host_id, mode, max_players)
  VALUES (v_code, p_game, v_uid, v_mode, v_max)
  RETURNING id INTO v_id;

  INSERT INTO public.cp_game_table_seats (table_id, user_id, seat_no, start_balance_cp)
  VALUES (v_id, v_uid, 1, v_balance);

  RETURN public._cp_table_payload(v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_table_join(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_table public.cp_game_tables%ROWTYPE;
  v_count integer;
  v_seat smallint;
  v_balance bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_code IS NULL OR length(trim(p_code)) < 4 THEN
    RAISE EXCEPTION 'Code de table invalide';
  END IF;

  SELECT * INTO v_table
    FROM public.cp_game_tables
   WHERE code = upper(trim(p_code))
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Table introuvable';
  END IF;
  IF v_table.status NOT IN ('open', 'live') THEN
    RAISE EXCEPTION 'Cette table n’accepte plus de joueurs';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.cp_game_table_seats
     WHERE table_id = v_table.id AND user_id = v_uid
  ) THEN
    RETURN public._cp_table_payload(v_table.id);
  END IF;

  SELECT count(*) INTO v_count
    FROM public.cp_game_table_seats
   WHERE table_id = v_table.id;
  IF v_count >= v_table.max_players THEN
    RAISE EXCEPTION 'Table complète';
  END IF;

  SELECT coalesce(max(seat_no), 0) + 1 INTO v_seat
    FROM public.cp_game_table_seats
   WHERE table_id = v_table.id;
  SELECT jetons_cp INTO v_balance FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.cp_game_table_seats (table_id, user_id, seat_no, start_balance_cp)
  VALUES (v_table.id, v_uid, v_seat, coalesce(v_balance, 0));

  RETURN public._cp_table_payload(v_table.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_table_get(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT id INTO v_id
    FROM public.cp_game_tables
   WHERE code = upper(trim(p_code));
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Table introuvable';
  END IF;
  RETURN public._cp_table_payload(v_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- Cycle de vie
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cp_table_start(p_table_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_table public.cp_game_tables%ROWTYPE;
  v_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT * INTO v_table
    FROM public.cp_game_tables
   WHERE id = p_table_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Table introuvable';
  END IF;
  IF v_table.host_id <> v_uid THEN
    RAISE EXCEPTION 'Seul l’hôte peut lancer la table';
  END IF;
  IF v_table.status <> 'open' THEN
    RAISE EXCEPTION 'Cette table ne peut plus être lancée';
  END IF;
  SELECT count(*) INTO v_count FROM public.cp_game_table_seats WHERE table_id = p_table_id;
  IF v_count < 1 THEN
    RAISE EXCEPTION 'Aucun joueur à la table';
  END IF;
  UPDATE public.cp_game_tables
     SET status = 'live', started_at = coalesce(started_at, now())
   WHERE id = p_table_id;
  RETURN public._cp_table_payload(p_table_id);
END;
$$;

CREATE OR REPLACE FUNCTION public._cp_table_settle(p_table_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table public.cp_game_tables%ROWTYPE;
  v_seat record;
  v_xp bigint;
  v_level integer;
  v_new_level integer;
  v_diamonds bigint;
  v_seat_count integer;
  v_today_xp integer;
  v_award integer;
BEGIN
  SELECT * INTO v_table
    FROM public.cp_game_tables
   WHERE id = p_table_id
   FOR UPDATE;
  IF NOT FOUND OR v_table.status = 'finished' THEN
    RETURN;
  END IF;
  IF v_table.status = 'cancelled' THEN
    RETURN;
  END IF;

  SELECT count(*) INTO v_seat_count
    FROM public.cp_game_table_seats
   WHERE table_id = p_table_id;

  UPDATE public.cp_game_table_seats s
     SET score = greatest(0, coalesce(p.jetons_cp, 0) - s.start_balance_cp),
         reported_at = now()
    FROM public.profiles p
   WHERE p.id = s.user_id
     AND s.table_id = p_table_id;

  WITH ranked AS (
    SELECT user_id,
           row_number() OVER (ORDER BY score DESC, joined_at ASC) AS rn
      FROM public.cp_game_table_seats
     WHERE table_id = p_table_id
  )
  UPDATE public.cp_game_table_seats s
     SET rank = r.rn,
         xp_awarded = CASE
           WHEN v_seat_count < 2 OR v_table.started_at IS NULL THEN 0
           WHEN r.rn = 1 THEN 60
           WHEN r.rn = 2 THEN 40
           WHEN r.rn = 3 THEN 25
           ELSE 10
         END
    FROM ranked r
   WHERE s.table_id = p_table_id
     AND s.user_id = r.user_id;

  FOR v_seat IN
    SELECT user_id, xp_awarded
      FROM public.cp_game_table_seats
     WHERE table_id = p_table_id
       AND xp_awarded > 0
  LOOP
    SELECT coalesce(xp, 0), greatest(1, coalesce(level, 1))
      INTO v_xp, v_level
      FROM public.profiles
     WHERE id = v_seat.user_id
     FOR UPDATE;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;
    SELECT coalesce(sum(s2.xp_awarded), 0) INTO v_today_xp
      FROM public.cp_game_table_seats s2
      JOIN public.cp_game_tables t2 ON t2.id = s2.table_id
     WHERE s2.user_id = v_seat.user_id
       AND t2.status = 'finished'
       AND t2.finished_at > now() - interval '1 day'
       AND s2.table_id <> p_table_id;
    v_award := least(v_seat.xp_awarded, greatest(0, 120 - v_today_xp));
    IF v_award <= 0 THEN
      UPDATE public.cp_game_table_seats
         SET xp_awarded = 0
       WHERE table_id = p_table_id AND user_id = v_seat.user_id;
      CONTINUE;
    END IF;
    UPDATE public.cp_game_table_seats
       SET xp_awarded = v_award
     WHERE table_id = p_table_id AND user_id = v_seat.user_id;
    v_xp := v_xp + v_award;
    v_new_level := greatest(1, floor(sqrt(v_xp::numeric / 1000))::integer + 1);
    v_diamonds := 0;
    IF v_new_level > v_level THEN
      v_diamonds := 50 * ((v_new_level * (v_new_level + 1) / 2) - (v_level * (v_level + 1) / 2));
    END IF;
    UPDATE public.profiles
       SET xp = v_xp,
           level = v_new_level,
           diamonds = coalesce(diamonds, 0) + v_diamonds
     WHERE id = v_seat.user_id;
  END LOOP;

  UPDATE public.cp_game_tables
     SET status = 'finished', finished_at = now()
   WHERE id = p_table_id;
END;
$$;

REVOKE ALL ON FUNCTION public._cp_table_settle(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cp_table_close(p_table_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT host_id INTO v_host FROM public.cp_game_tables WHERE id = p_table_id FOR UPDATE;
  IF v_host IS NULL THEN
    RAISE EXCEPTION 'Table introuvable';
  END IF;
  IF v_host <> v_uid THEN
    RAISE EXCEPTION 'Seul l’hôte peut clôturer la table';
  END IF;
  PERFORM public._cp_table_settle(p_table_id);
  RETURN public._cp_table_payload(p_table_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.cp_table_leave(p_table_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_table public.cp_game_tables%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT * INTO v_table FROM public.cp_game_tables WHERE id = p_table_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('left', true);
  END IF;
  IF v_table.host_id = v_uid THEN
    IF v_table.status = 'live' THEN
      RAISE EXCEPTION 'Clôturez la table avant de la quitter';
    END IF;
    UPDATE public.cp_game_tables
       SET status = 'cancelled', finished_at = now()
     WHERE id = p_table_id;
    RETURN jsonb_build_object('left', true, 'cancelled', true);
  END IF;
  IF v_table.status NOT IN ('open', 'live') THEN
    RAISE EXCEPTION 'La table est déjà terminée';
  END IF;
  DELETE FROM public.cp_game_table_seats
   WHERE table_id = p_table_id AND user_id = v_uid;
  RETURN jsonb_build_object('left', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- Découverte
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cp_table_list(
  p_game text DEFAULT NULL,
  p_limit integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 12), 30));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC)
    FROM (
      SELECT t.code,
             t.game,
             t.mode,
             t.status,
             t.max_players,
             t.created_at,
             coalesce(p.username, 'Player') AS host,
             (SELECT count(*) FROM public.cp_game_table_seats s WHERE s.table_id = t.id) AS seats
        FROM public.cp_game_tables t
        JOIN public.profiles p ON p.id = t.host_id
       WHERE t.status IN ('open', 'live')
         AND t.created_at > now() - interval '6 hours'
         AND (p_game IS NULL OR t.game = p_game)
       ORDER BY t.created_at DESC
       LIMIT v_limit
    ) x
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.cp_table_create(text, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_table_join(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_table_get(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_table_start(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_table_close(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_table_leave(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cp_table_list(text, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.cp_table_create(text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_table_join(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_table_get(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_table_start(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_table_close(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_table_leave(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cp_table_list(text, integer) TO authenticated;

COMMIT;
