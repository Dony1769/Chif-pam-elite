-- ChifPam Next — privilèges de colonnes sur profiles
-- Date: 2026-12-30
-- RLS est au niveau ligne : les politiques « update own profile » laissaient un utilisateur
-- modifier ses propres jetons_cp, balance, role, is_banned, vip_status, xp, etc.
-- On révoque l'écriture globale et on n'autorise que les colonnes d'identité publique.
-- Les RPC security definer et le service_role continuent de gérer les soldes et les rôles.

BEGIN;

REVOKE UPDATE ON public.profiles FROM anon, authenticated;
REVOKE INSERT ON public.profiles FROM anon, authenticated;

GRANT UPDATE (username, avatar_url, title, public_profile) ON public.profiles TO authenticated;

COMMIT;
