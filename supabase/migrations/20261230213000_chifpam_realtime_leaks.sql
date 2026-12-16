-- ChifPam Next — ferme les fuites Realtime
-- Date: 2026-12-30
-- 1) `profiles.password` est un vestige de l'ancienne authentification. La colonne est
--    sauvegardée puis retirée de `profiles` : Realtime diffuse la ligne entière et ne respecte
--    pas les privilèges de colonne. Supabase Auth reste la source des mots de passe.
-- 2) `tirages` était publié en Realtime avec `chiffre_gagnant`. Le tirage est retiré de la
--    publication ; la page joueur interroge les colonnes publiques par polling.

BEGIN;

CREATE TABLE IF NOT EXISTS public.profiles_legacy_password_backup (
  profile_id uuid PRIMARY KEY,
  password text,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.profiles_legacy_password_backup (profile_id, password)
SELECT id, password FROM public.profiles WHERE password IS NOT NULL
ON CONFLICT (profile_id) DO NOTHING;

ALTER TABLE public.profiles_legacy_password_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles_legacy_password_backup FROM anon, authenticated;

ALTER TABLE public.profiles DROP COLUMN IF EXISTS password;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tirages'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.tirages;
  END IF;
END $$;

COMMIT;
