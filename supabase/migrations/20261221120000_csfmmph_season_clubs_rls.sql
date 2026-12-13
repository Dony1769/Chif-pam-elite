-- CSFMMPH — la lecture publique du catalogue de clubs ne doit pas échouer.
--
-- La politique `csf_season_clubs_read` (anon, authenticated) appelait
-- `csf_can_manage_season`, dont l'exécution est révoquée pour `anon`.
-- PostgreSQL évalue la condition complète : toute lecture anonyme de
-- `csf_season_clubs` levait « permission denied for function
-- csf_can_manage_season ». La page de candidature, servie avec la clé
-- anonyme, ne voyait donc aucun club et affichait « Clubs en préparation » :
-- plus personne ne pouvait candidater.
--
-- Deux politiques distinctes : le public ne dépend que de
-- `csf_season_is_public`, les comptes connectés gardent l'accès gestionnaire.

begin;

drop policy if exists csf_season_clubs_read on public.csf_season_clubs;
drop policy if exists csf_season_clubs_read_public on public.csf_season_clubs;
drop policy if exists csf_season_clubs_read_staff on public.csf_season_clubs;

create policy csf_season_clubs_read_public on public.csf_season_clubs
  for select to anon
  using (public.csf_season_is_public(season_id));

create policy csf_season_clubs_read_staff on public.csf_season_clubs
  for select to authenticated
  using (public.csf_season_is_public(season_id) or public.csf_can_manage_season(season_id));

commit;
