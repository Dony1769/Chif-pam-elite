-- ChifPam Next — vue publique des tirages, table réservée à l'administration
-- Date: 2026-12-30
-- Les politiques SELECT `true` exposaient `chiffre_gagnant` à tous. On les retire :
-- la table reste lisible par les administrateurs (RLS `is_admin()`), et les joueurs lisent
-- `tirages_public`, qui ne contient jamais le chiffre gagnant.

BEGIN;

DROP POLICY IF EXISTS "Tout le monde peut voir les tirages" ON public.tirages;
DROP POLICY IF EXISTS public_consultation ON public.tirages;

-- Les privilèges de table sont restaurés pour que les administrateurs puissent lire `*`.
-- Les joueurs n'obtiennent aucune ligne : aucune politique SELECT ne les autorise.
GRANT SELECT ON public.tirages TO anon, authenticated;

CREATE OR REPLACE VIEW public.tirages_public AS
SELECT id, id_tirage, moment, chiffres_visibles, multiplicateur, status, created_at
FROM public.tirages;

GRANT SELECT ON public.tirages_public TO anon, authenticated;

COMMIT;
