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
