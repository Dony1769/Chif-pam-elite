-- ChifPam Next — masque le chiffre gagnant des tirages publics
-- Date: 2026-12-30
-- `tirages` était lisible avec `*` par anon/authenticated, y compris `chiffre_gagnant`.
-- Le client n'a besoin que des chiffres visibles, du multiplicateur et du statut.
-- Le tirage et l'administration passent par le service_role / les RPC.

BEGIN;

REVOKE SELECT ON public.tirages FROM anon, authenticated;

GRANT SELECT (id, id_tirage, moment, chiffres_visibles, multiplicateur, status, created_at)
  ON public.tirages TO anon, authenticated;

COMMIT;
