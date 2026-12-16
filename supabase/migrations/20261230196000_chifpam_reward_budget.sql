-- ChifPam Next — les récompenses CP passent par le budget utilisateurs
-- Date: 2026-12-30
--
-- Les calendriers et les tâches créditaient jetons_cp directement, sans
-- ledger ni budget. Elles passent désormais par cp_credit(..., 'user_rewards')
-- et refusent toute attribution si le budget est épuisé. La récompense
-- journalière reste unique par jour ; les tâches restent liées au user.

BEGIN;

CREATE OR REPLACE FUNCTION public.claim_calendar_reward(p_user_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := current_date;
  v_day_num integer := extract(day FROM current_date)::integer;
  v_reward record;
  v_profile public.profiles%ROWTYPE;
  v_old_level integer;
  v_new_level integer;
  v_new_xp bigint;
  v_diamonds_rewarded bigint := 0;
BEGIN
  IF auth.role() <> 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_calendar_claims WHERE user_id = p_user_id AND claim_date = v_today) THEN
    RETURN json_build_object('success', false, 'message', 'Déjà réclamé pour le ' || v_day_num);
  END IF;

  SELECT * INTO v_reward FROM public.daily_rewards_config WHERE day_number = v_day_num;
  IF NOT FOUND THEN
    v_reward := row(v_day_num, 'cp', 10, false);
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'message', 'Profil introuvable');
  END IF;

  v_old_level := greatest(1, coalesce(v_profile.level, 1));

  IF v_reward.reward_type = 'cp' THEN
    PERFORM public.cp_credit(
      p_user_id,
      greatest(v_reward.amount, 0)::bigint,
      'daily_reward',
      v_today::text,
      'daily:' || p_user_id || ':' || v_today,
      'user_rewards'
    );
  END IF;

  UPDATE public.profiles
     SET diamonds = coalesce(diamonds, 0) + CASE WHEN v_reward.reward_type = 'diamonds' THEN v_reward.amount ELSE 0 END,
         xp = coalesce(xp, 0) + CASE WHEN v_reward.reward_type = 'xp' THEN v_reward.amount ELSE 0 END
   WHERE id = p_user_id
   RETURNING * INTO v_profile;

  v_new_xp := coalesce(v_profile.xp, 0);
  v_new_level := greatest(1, floor(sqrt(v_new_xp::numeric / 1000))::integer + 1);
  IF v_new_level > v_old_level THEN
    v_diamonds_rewarded := 50 * ((v_new_level * (v_new_level + 1) / 2) - (v_old_level * (v_old_level + 1) / 2));
    UPDATE public.profiles
       SET level = v_new_level, diamonds = coalesce(diamonds, 0) + v_diamonds_rewarded
     WHERE id = p_user_id
     RETURNING * INTO v_profile;
  END IF;

  INSERT INTO public.user_calendar_claims (user_id, claim_date, day_number, reward_amount, reward_type)
  VALUES (p_user_id, v_today, v_day_num, v_reward.amount, v_reward.reward_type);

  RETURN json_build_object(
    'success', true,
    'day_number', v_day_num,
    'new_cp', v_profile.jetons_cp,
    'new_diamonds', v_profile.diamonds,
    'new_xp', v_profile.xp,
    'old_level', v_old_level,
    'new_level', v_new_level,
    'level_up', v_new_level > v_old_level,
    'leveled_up', v_new_level > v_old_level,
    'diamonds_rewarded', v_diamonds_rewarded,
    'next_level_xp', v_new_level * v_new_level * 1000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_calendar_reward(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_calendar_reward(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_task_reward(p_user_id uuid, p_task_code text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_progress integer;
  v_target integer;
  v_claimed boolean;
  v_reward_type text;
  v_amount integer;
  v_new_cp bigint;
  v_new_diamonds bigint;
  v_new_xp bigint;
  v_new_level integer;
BEGIN
  IF auth.role() <> 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT p.progress, p.is_claimed, c.target_count, c.reward_type, c.reward_amount
    INTO v_progress, v_claimed, v_target, v_reward_type, v_amount
    FROM public.user_tasks_progress p
    JOIN public.tasks_config c ON p.task_code = c.code
   WHERE p.user_id = p_user_id
     AND p.task_code = p_task_code
     AND p.last_updated = current_date;

  IF v_progress IS NULL OR v_progress < v_target OR v_claimed IS TRUE THEN
    RETURN json_build_object('success', false, 'message', 'Tâche non terminée ou déjà réclamée');
  END IF;

  IF v_reward_type = 'cp' THEN
    PERFORM public.cp_credit(
      p_user_id,
      greatest(v_amount, 0)::bigint,
      'task_reward',
      p_task_code,
      'task:' || p_user_id || ':' || p_task_code || ':' || current_date,
      'user_rewards'
    );
  END IF;

  UPDATE public.profiles
     SET diamonds = coalesce(diamonds, 0) + CASE WHEN v_reward_type = 'diamonds' THEN v_amount ELSE 0 END,
         xp = coalesce(xp, 0) + CASE WHEN v_reward_type = 'xp' THEN v_amount ELSE 0 END
   WHERE id = p_user_id
   RETURNING jetons_cp, diamonds, xp, level INTO v_new_cp, v_new_diamonds, v_new_xp, v_new_level;

  UPDATE public.user_tasks_progress
     SET is_claimed = true
   WHERE user_id = p_user_id AND task_code = p_task_code;

  RETURN json_build_object(
    'success', true,
    'new_cp', v_new_cp,
    'new_diamonds', v_new_diamonds,
    'new_xp', v_new_xp,
    'new_level', v_new_level
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_task_reward(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_task_reward(uuid, text) TO authenticated, service_role;

COMMIT;
