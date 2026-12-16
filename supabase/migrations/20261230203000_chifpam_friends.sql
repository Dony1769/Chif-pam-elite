-- ChifPam Next — amis, demandes et invitations
-- Date: 2026-12-30

BEGIN;

CREATE TABLE IF NOT EXISTS public.chifpam_friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CONSTRAINT chifpam_friendships_no_self CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS chifpam_friendships_pair_uidx
  ON public.chifpam_friendships (
    least(requester_id, addressee_id),
    greatest(requester_id, addressee_id)
  );

CREATE INDEX IF NOT EXISTS chifpam_friendships_requester_idx
  ON public.chifpam_friendships (requester_id, status);
CREATE INDEX IF NOT EXISTS chifpam_friendships_addressee_idx
  ON public.chifpam_friendships (addressee_id, status);

ALTER TABLE public.chifpam_friendships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chifpam_friendships_select_own" ON public.chifpam_friendships;
CREATE POLICY "chifpam_friendships_select_own" ON public.chifpam_friendships
  FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid());

REVOKE ALL ON public.chifpam_friendships FROM PUBLIC, anon;
GRANT SELECT ON public.chifpam_friendships TO authenticated;

CREATE OR REPLACE FUNCTION public.chifpam_friend_search(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := '%' || lower(trim(coalesce(p_query, ''))) || '%';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF length(trim(coalesce(p_query, ''))) < 2 THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', p.id,
      'username', coalesce(p.username, 'Joueur'),
      'avatar_url', p.avatar_url,
      'level', coalesce(p.level, 1),
      'vip_status', p.vip_status,
      'matches', (SELECT count(*) FROM public.arena_participants ap WHERE ap.user_id = p.id),
      'friendship_id', f.id,
      'friendship_status', f.status,
      'friendship_direction', CASE
        WHEN f.id IS NULL THEN NULL
        WHEN f.requester_id = v_uid THEN 'outgoing'
        ELSE 'incoming'
      END
    ) ORDER BY p.username)
    FROM public.profiles p
    LEFT JOIN public.chifpam_friendships f
      ON (f.requester_id = v_uid AND f.addressee_id = p.id)
      OR (f.addressee_id = v_uid AND f.requester_id = p.id)
    WHERE p.id <> v_uid
      AND coalesce(p.is_banned, false) = false
      AND lower(coalesce(p.username, '')) LIKE v_q
    LIMIT 20
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_friend_request(p_addressee uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.chifpam_friendships%ROWTYPE;
  v_today integer;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  IF p_addressee IS NULL OR p_addressee = v_uid THEN
    RAISE EXCEPTION 'Destinataire invalide';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = p_addressee AND coalesce(is_banned, false) = false
  ) THEN
    RAISE EXCEPTION 'Joueur introuvable';
  END IF;

  SELECT count(*) INTO v_today
    FROM public.chifpam_friendships
   WHERE requester_id = v_uid
     AND created_at >= now() - interval '24 hours';
  IF v_today >= 20 THEN
    RAISE EXCEPTION 'Trop de demandes envoyées aujourd’hui';
  END IF;

  SELECT * INTO v_existing
    FROM public.chifpam_friendships
   WHERE (requester_id = v_uid AND addressee_id = p_addressee)
      OR (requester_id = p_addressee AND addressee_id = v_uid)
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing.status = 'accepted' THEN
      RETURN jsonb_build_object('status', 'already_friends', 'friendship_id', v_existing.id);
    END IF;
    IF v_existing.status = 'pending' AND v_existing.requester_id = v_uid THEN
      RETURN jsonb_build_object('status', 'pending', 'friendship_id', v_existing.id);
    END IF;
    IF v_existing.status = 'pending' AND v_existing.addressee_id = v_uid THEN
      UPDATE public.chifpam_friendships
         SET status = 'accepted', responded_at = now()
       WHERE id = v_existing.id;
      PERFORM public.chifpam_notify(p_addressee, 'Demande acceptée', 'Vous êtes maintenant amis.', 'success', '/client/friends');
      RETURN jsonb_build_object('status', 'accepted', 'friendship_id', v_existing.id);
    END IF;
    UPDATE public.chifpam_friendships
       SET requester_id = v_uid,
           addressee_id = p_addressee,
           status = 'pending',
           created_at = now(),
           responded_at = null
     WHERE id = v_existing.id
     RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.chifpam_friendships (requester_id, addressee_id)
    VALUES (v_uid, p_addressee)
    RETURNING id INTO v_id;
  END IF;

  PERFORM public.chifpam_notify(p_addressee, 'Nouvelle demande d’ami', 'Un joueur souhaite vous ajouter.', 'info', '/client/friends');
  RETURN jsonb_build_object('status', 'pending', 'friendship_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_friend_respond(p_friendship uuid, p_accept boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.chifpam_friendships%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise';
  END IF;
  SELECT * INTO v_row FROM public.chifpam_friendships WHERE id = p_friendship FOR UPDATE;
  IF NOT FOUND OR v_row.addressee_id <> v_uid THEN
    RAISE EXCEPTION 'Demande introuvable';
  END IF;
  IF v_row.status <> 'pending' THEN
    RETURN jsonb_build_object('status', v_row.status);
  END IF;

  UPDATE public.chifpam_friendships
     SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
         responded_at = now()
   WHERE id = p_friendship;

  IF p_accept THEN
    PERFORM public.chifpam_notify(v_row.requester_id, 'Demande acceptée', 'Vous êtes maintenant amis.', 'success', '/client/friends');
  END IF;

  RETURN jsonb_build_object('status', CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_friend_remove(p_friend uuid)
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
  DELETE FROM public.chifpam_friendships
   WHERE (requester_id = v_uid AND addressee_id = p_friend)
      OR (addressee_id = v_uid AND requester_id = p_friend);
  RETURN jsonb_build_object('removed', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_friend_list()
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
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', p.id,
      'username', coalesce(p.username, 'Joueur'),
      'avatar_url', p.avatar_url,
      'level', coalesce(p.level, 1),
      'vip_status', p.vip_status,
      'matches', (SELECT count(*) FROM public.arena_participants ap WHERE ap.user_id = p.id),
      'friendship_id', f.id,
      'since', f.responded_at
    ) ORDER BY p.username)
    FROM public.chifpam_friendships f
    JOIN public.profiles p ON p.id = CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.chifpam_friend_requests()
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
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', f.id,
      'direction', CASE WHEN f.addressee_id = v_uid THEN 'incoming' ELSE 'outgoing' END,
      'other_id', CASE WHEN f.addressee_id = v_uid THEN f.requester_id ELSE f.addressee_id END,
      'other_name', coalesce(p.username, 'Joueur'),
      'other_avatar', p.avatar_url,
      'other_level', coalesce(p.level, 1),
      'created_at', f.created_at
    ) ORDER BY f.created_at DESC)
    FROM public.chifpam_friendships f
    JOIN public.profiles p ON p.id = CASE WHEN f.addressee_id = v_uid THEN f.requester_id ELSE f.addressee_id END
    WHERE f.status = 'pending'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.chifpam_friend_search(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_friend_request(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_friend_respond(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_friend_remove(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_friend_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chifpam_friend_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chifpam_friend_search(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_friend_request(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_friend_respond(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_friend_remove(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_friend_list() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.chifpam_friend_requests() TO authenticated, service_role;

COMMIT;
