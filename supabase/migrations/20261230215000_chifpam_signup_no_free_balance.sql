-- ChifPam Next — inscription sans création de solde
-- Date: 2026-12-30
-- Les triggers d'inscription créditaient 10 HTG « bonus de bienvenue » (création monétaire).
-- Le solde de départ devient 0 ; le parrainage reste enregistré et notifié.
-- Le téléphone vient des metadata, avec repli sur auth.users.phone.

BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_referral_code text := NEW.raw_user_meta_data->>'referral_code';
  v_referrer_id uuid := NULL;
  v_phone text := coalesce(NEW.raw_user_meta_data->>'phone', NEW.phone, '');
  v_username text := coalesce(nullif(trim(NEW.raw_user_meta_data->>'username'), ''), split_part(coalesce(NEW.email, ''), '@', 1), 'Player');
BEGIN
  IF v_referral_code IS NOT NULL AND length(trim(v_referral_code)) > 0 THEN
    SELECT id INTO v_referrer_id
    FROM public.profiles
    WHERE lower(referral_code) = lower(trim(v_referral_code))
       OR lower(username) = lower(trim(v_referral_code))
       OR lower(id::text) = lower(trim(v_referral_code))
    LIMIT 1;
  END IF;

  INSERT INTO public.profiles (id, phone, username, email, balance, referred_by, created_at)
  VALUES (NEW.id, v_phone, v_username, NEW.email, 0, v_referrer_id, now());

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_referrer_id uuid;
BEGIN
  IF (NEW.raw_user_meta_data->>'referral_code') IS NOT NULL THEN
    SELECT id INTO v_referrer_id
    FROM public.profiles
    WHERE lower(referral_code) = lower(trim(NEW.raw_user_meta_data->>'referral_code'))
       OR lower(username) = lower(trim(NEW.raw_user_meta_data->>'referral_code'))
    LIMIT 1;

    IF v_referrer_id IS NOT NULL THEN
      UPDATE public.profiles SET referred_by = v_referrer_id WHERE id = NEW.id;
      INSERT INTO public.notifications (user_id, title, content, type)
      VALUES (v_referrer_id, 'Nouveau Junior ! 👥', 'Un ami a rejoint Chif Pam avec votre code.', 'system');
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

COMMIT;
