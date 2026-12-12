-- CSFMMPH — palmarès historique : saisie réservée au principal, lecture publique.
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_legacy_honours.sql

\set ON_ERROR_STOP on

insert into auth.users (email, raw_user_meta_data)
values ('honours-admin@csf.test', '{"app":"csfmmph","nickname":"HONOURS-ADMIN"}'::jsonb);
insert into auth.users (email, raw_user_meta_data)
values ('honours-player@csf.test', '{"app":"csfmmph","nickname":"HONOURS-PLAYER"}'::jsonb);

-- Le routeur d'inscription crée le membre ; on le complète si le harnais ne le fait pas.
insert into public.csf_members (id, community_code, nickname, nickname_normalized)
select u.id, 'CSF-900001', 'HONOURS-ADMIN', 'honours-admin'
from auth.users u where u.email = 'honours-admin@csf.test'
on conflict (id) do nothing;
insert into public.csf_members (id, community_code, nickname, nickname_normalized)
select u.id, 'CSF-900002', 'HONOURS-PLAYER', 'honours-player'
from auth.users u where u.email = 'honours-player@csf.test'
on conflict (id) do nothing;

select id as admin_id from public.csf_members where nickname = 'HONOURS-ADMIN' \gset
select id as player_id from public.csf_members where nickname = 'HONOURS-PLAYER' \gset

insert into public.csf_championships (slug, name, kind, status)
values ('csfmmph-honours-test', 'CSFMMPH Test Honours', 'league', 'running')
on conflict (slug) do nothing;

-- 1. Un joueur sans rôle principal ne peut rien saisir.
set role authenticated;
select set_config('request.jwt.claim.sub', :'player_id', false);
do $$
begin
  begin
    perform public.csf_set_legacy_honour(
      (select id from public.csf_members where nickname = 'HONOURS-PLAYER'),
      (select id from public.csf_championships where slug = 'csfmmph-honours-test'),
      'champion', 3);
    raise exception 'ECHEC: un non-principal a pu saisir un titre historique';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Le principal saisit, puis corrige le compteur : une seule ligne.
insert into public.csf_admin_assignments (member_id, role)
values (:'admin_id', 'principal')
on conflict do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', :'admin_id', false);

select public.csf_set_legacy_honour(
  (select id from public.csf_members where nickname = 'HONOURS-PLAYER'),
  (select id from public.csf_championships where slug = 'csfmmph-honours-test'),
  'champion', 3, '2019-2022', 'Édition fondatrice');

select public.csf_set_legacy_honour(
  (select id from public.csf_members where nickname = 'HONOURS-PLAYER'),
  (select id from public.csf_championships where slug = 'csfmmph-honours-test'),
  'champion', 4);

select public.csf_set_legacy_honour(
  (select id from public.csf_members where nickname = 'HONOURS-PLAYER'),
  (select id from public.csf_championships where slug = 'csfmmph-honours-test'),
  'top_scorer', 2) as scorer_id \gset

do $$
begin
  if (select count(*) from public.csf_legacy_honours h
       join public.csf_championships c on c.id = h.championship_id
      where c.slug = 'csfmmph-honours-test') <> 2 then
    raise exception 'ECHEC: deux distinctions attendues';
  end if;
  if (select h.titles_count from public.csf_legacy_honours h
       join public.csf_trophies t on t.id = h.trophy_id
       join public.csf_championships c on c.id = h.championship_id
      where c.slug = 'csfmmph-honours-test' and t.code = 'champion') <> 4 then
    raise exception 'ECHEC: la correction du compteur n''a pas remplacé la ligne';
  end if;
  if (select count(*) from public.csf_audit_logs where action = 'legacy_honour.set') < 3 then
    raise exception 'ECHEC: journal d''audit incomplet';
  end if;
end $$;

-- 3. Une distinction inconnue est refusée.
do $$
begin
  begin
    perform public.csf_set_legacy_honour(
      (select id from public.csf_members where nickname = 'HONOURS-PLAYER'),
      (select id from public.csf_championships where slug = 'csfmmph-honours-test'),
      'licorne', 1);
    raise exception 'ECHEC: code de distinction inconnu accepté';
  exception when no_data_found then null;
  end;
end $$;

reset role;

-- 4. Lecture publique, écriture directe interdite.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
begin
  if not exists (
    select 1 from public.csf_legacy_honours h
    join public.csf_championships c on c.id = h.championship_id
    where c.slug = 'csfmmph-honours-test'
  ) then
    raise exception 'ECHEC: lecture anonyme impossible';
  end if;
  begin
    insert into public.csf_legacy_honours (member_id, championship_id, trophy_id, titles_count)
    values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 1);
    raise exception 'ECHEC: écriture directe autorisée';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 5. Suppression réservée au principal, avec trace d'audit.
set role authenticated;
select set_config('request.jwt.claim.sub', :'admin_id', false);
select public.csf_remove_legacy_honour(:'scorer_id');
reset role;

select count(*) as remaining from public.csf_legacy_honours where id = :'scorer_id' \gset
\if :remaining
  \echo 'ECHEC: suppression non appliquée'
  \quit 1
\endif

do $$
begin
  if (select count(*) from public.csf_audit_logs where action = 'legacy_honour.remove') < 1 then
    raise exception 'ECHEC: audit de suppression manquant';
  end if;
end $$;

select 'PALMARES HISTORIQUE OK' as resultat;
