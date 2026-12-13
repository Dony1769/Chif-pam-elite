-- CSFMMPH — introspection préalable (LECTURE SEULE)
-- À exécuter dans le SQL Editor du projet Supabase ChifPam.
-- Aucun objet n'est créé, modifié ou supprimé.
-- Copier l'intégralité du résultat (chaque requête) et le transmettre avant
-- d'appliquer la migration du routeur d'authentification.

-- 1. Version du serveur
select version() as postgres_version;

-- 2. Déclencheurs sur auth.users (nom, définition, fonction appelée)
select
  t.tgname                              as trigger_name,
  pg_get_triggerdef(t.oid)              as trigger_definition,
  n.nspname || '.' || p.proname         as function_name,
  p.prosecdef                           as security_definer,
  p.proconfig                           as function_config
from pg_trigger t
join pg_proc p on p.oid = t.tgfoid
join pg_namespace n on n.oid = p.pronamespace
where t.tgrelid = 'auth.users'::regclass
  and not t.tgisinternal
order by t.tgname;

-- 3. Corps complet des fonctions d'inscription
select
  n.nspname || '.' || p.proname as function_name,
  pg_get_functiondef(p.oid)     as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('handle_new_user', 'handle_new_user_referral', 'handle_new_user_referral_code')
order by p.proname;

-- 4. Structure actuelle de public.profiles
select column_name, data_type, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;

-- 5. Contraintes et index de public.profiles
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.profiles'::regclass
order by conname;

-- 6. Buckets Storage et politiques
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by name;

select policyname, cmd, roles::text, qual, with_check
from pg_policies
where schemaname = 'storage'
order by policyname;

-- 7. Objets csf_* déjà présents (doit être vide avant la première migration)
select tablename
from pg_tables
where schemaname = 'public' and tablename like 'csf\_%'
order by tablename;

-- 8. Extensions installées
select extname, extversion
from pg_extension
order by extname;

-- 9. Paramètres Auth utiles (confirmation email, inscriptions)
select name, value
from auth.instances
limit 1;

-- 10. Volumétrie de référence (pour dimensionner les index)
select
  (select count(*) from auth.users)       as auth_users,
  (select count(*) from public.profiles)  as profiles;

-- 8. CSFMMPH — état du catalogue et des inscriptions (lecture seule)
--    C'est le contrôle qui aurait signalé une saison ouverte sans club :
--    sans club autorisé, aucune candidature n'est possible.
select to_regclass('public.csf_clubs') is not null as csf_ready \gset
\if :csf_ready

select 'clubs_actifs' as objet, count(*)::text as valeur from public.csf_clubs where active
union all
select 'clubs_par_championnat', count(distinct league_name)::text from public.csf_clubs where active
union all
select 'season_clubs', count(*)::text from public.csf_season_clubs where active
union all
select 'saisons_ouvertes', count(*)::text from public.csf_seasons where status <> 'archived'
union all
select 'saisons_sans_club', count(*)::text
  from public.csf_seasons s
 where s.status <> 'archived'
   and not exists (
     select 1 from public.csf_season_clubs sc where sc.season_id = s.id and sc.active
   )
union all
select 'candidatures_en_attente', count(*)::text
  from public.csf_season_applications where status = 'pending';

select c.name as championnat,
       s.label as saison,
       s.status,
       (select count(*) from public.csf_season_clubs sc where sc.season_id = s.id and sc.active) as clubs_autorises,
       (select count(*) from public.csf_season_applications a where a.season_id = s.id) as candidatures
  from public.csf_seasons s
  join public.csf_championships c on c.id = s.championship_id
 where s.status <> 'archived'
 order by c.name, s.created_at desc;

select league_name, count(*) as clubs
  from public.csf_clubs
 where active
 group by league_name
 order by league_name;

\endif

select to_regclass('public.csfmmph_migration_ledger') is not null as ledger_ready \gset
\if :ledger_ready
select filename, status, applied_at from public.csfmmph_migration_ledger order by filename;
\endif
