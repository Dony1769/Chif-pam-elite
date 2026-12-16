-- ChifPam Next — durcissement RLS des tables financières
-- Date: 2026-12-30
-- Corrige des politiques historiques trop permissives :
--   transactions : lecture de tous les comptes + modification publique
--   mises        : lecture de toutes les mises + modification publique
--   tirages      : administration publique
--   notifications: insertion publique

BEGIN;

-- Transactions
DROP POLICY IF EXISTS "Select transactions" ON public.transactions;
DROP POLICY IF EXISTS "Admin update transactions" ON public.transactions;
DROP POLICY IF EXISTS "public_user_select_own" ON public.transactions;
DROP POLICY IF EXISTS transactions_select_own ON public.transactions;
DROP POLICY IF EXISTS transactions_select_admin ON public.transactions;
DROP POLICY IF EXISTS transactions_update_admin ON public.transactions;

CREATE POLICY transactions_select_own ON public.transactions
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY transactions_select_admin ON public.transactions
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY transactions_update_admin ON public.transactions
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Mises
DROP POLICY IF EXISTS "Admin voit toutes les mises" ON public.mises;
DROP POLICY IF EXISTS "Admin modifie les mises pour paiement" ON public.mises;
DROP POLICY IF EXISTS mises_select_admin ON public.mises;
DROP POLICY IF EXISTS mises_update_admin ON public.mises;

CREATE POLICY mises_select_admin ON public.mises
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY mises_update_admin ON public.mises
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Tirages
DROP POLICY IF EXISTS "Admin total sur tirages" ON public.tirages;
DROP POLICY IF EXISTS tirages_admin_all ON public.tirages;

CREATE POLICY tirages_admin_all ON public.tirages
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Notifications : les RPC security definer insèrent, le client ne peut que lire/marquer les siennes
DROP POLICY IF EXISTS "Insertion_Systeme" ON public.notifications;
DROP POLICY IF EXISTS notifications_update_own ON public.notifications;

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

COMMIT;
