-- CSFMMPH — Ballon d'Or : la performance cumule les éditions du Week-end Challenge.
--
-- Le Week-end Challenge a sa propre numérotation d'édition (`1`, `2`, …) et
-- n'use pas l'`edition_no` de la saison principale. Le classement devait
-- retenir chacune des éditions jouées dans la fenêtre de l'édition, pas
-- seulement la plus récente : une seule victoire dans une édition toute neuve
-- ne doit pas effacer la campagne déjà disputée.
--
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_ballon_dor_special_accumulate.sql

\set ON_ERROR_STOP on

begin;

-- 10 membres nommables + AB01 promu principal pour ouvrir le scrutin.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'absa' || n || '@test.fixture'
from generate_series(1, 10) as n
on conflict (id) do nothing;

insert into public.csf_members (id, nickname, status)
select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'ABSA' || lpad(n::text, 2, '0'), 'active'
from generate_series(1, 10) as n
on conflict (id) do nothing;

update public.csf_members
   set community_code = 'ABSA-' || right(id::text, 2)
 where id::text like '00000000-0000-0000-0000-0000000000%';

insert into public.csf_admin_assignments (member_id, role)
values ('00000000-0000-0000-0000-000000000001', 'principal')
on conflict do nothing;

-- Championnat principal (ancre) + saison.
insert into public.csf_championships (id, slug, name, short_name, kind, category)
values ('00000000-0000-0000-0000-00000000ac01', 'absa-main-league', 'ABSA Main League', 'ABSA-L', 'league', 'main')
on conflict (id) do nothing;

-- La saison principale précède les éditions du WEC pour les placer dans sa fenêtre.
insert into public.csf_seasons (id, championship_id, label, edition_no, status, created_at)
values ('00000000-0000-0000-0000-00000000ac02', '00000000-0000-0000-0000-00000000ac01',
        'ABSA Main S1', 'AS1', 'running', now() - interval '40 days')
on conflict (id) do nothing;

-- Week-end Challenge : le championnat est semé, on crée deux éditions dans la
-- fenêtre de l'édition.
insert into public.csf_seasons (id, championship_id, label, edition_no, status, created_at)
values
 ('00000000-0000-0000-0000-00000000ad02', (select id from public.csf_championships where slug = 'week-end-challenge'), 'WEC Éd. 1', '1', 'completed', now() - interval '30 days'),
 ('00000000-0000-0000-0000-00000000ad03', (select id from public.csf_championships where slug = 'week-end-challenge'), 'WEC Éd. 2', '2', 'running', now() - interval '2 days')
on conflict (id) do nothing;

-- AB01 participe aux trois saisons ; les relevés ne portent que sur le WEC.
insert into public.csf_participations (id, season_id, member_id, status)
values
 ('00000000-0000-0000-0000-00000000ae01', '00000000-0000-0000-0000-00000000ac02', '00000000-0000-0000-0000-000000000001', 'active'),
 ('00000000-0000-0000-0000-00000000ae02', '00000000-0000-0000-0000-00000000ad02', '00000000-0000-0000-0000-000000000001', 'active'),
 ('00000000-0000-0000-0000-00000000ae03', '00000000-0000-0000-0000-00000000ad03', '00000000-0000-0000-0000-000000000001', 'active')
on conflict (season_id, member_id) do nothing;

insert into public.csf_season_stats
  (season_id, participation_id, position, played, wins, draws, losses, goals_for, goals_against, goal_diff, points)
values
 ('00000000-0000-0000-0000-00000000ad02', '00000000-0000-0000-0000-00000000ae02', 1,
  4, 3, 0, 1, 10, 4, 6, 9),
 ('00000000-0000-0000-0000-00000000ad03', '00000000-0000-0000-0000-00000000ae03', 1,
  1, 1, 0, 0, 2, 0, 2, 3)
on conflict (season_id, participation_id) do update
  set position = excluded.position, played = excluded.played, wins = excluded.wins,
      draws = excluded.draws, losses = excluded.losses, goals_for = excluded.goals_for,
      goals_against = excluded.goals_against, goal_diff = excluded.goal_diff, points = excluded.points;

-- Ouverture du scrutin (10 nommés) ancrée sur la saison principale.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

select set_config(
  'csf.absa_edition',
  (
    select public.csf_open_ballon_dor(
      'ABSA Ballon d''Or',
      (
        select jsonb_agg(jsonb_build_object(
          'memberId', ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
          'rank', n,
          'rating', 6.0,
          'matches', 8,
          'coverage', 0.8
        ))
        from generate_series(1, 10) as n
      ),
      '00000000-0000-0000-0000-00000000ac02',
      7
    )
  )::text,
  false
);

-- AB01 seul porte les deux éditions du WEC : la performance les cumule.
-- 4 matchs (3V) en Éd. 1 + 1 match (1V, 2-0) en Éd. 2 : 12 points/5 matchs =
-- 2,40 ppm → résultat 0,80, attaque 0,60, défense 0,80, volume 0,15, perf 59,3.
-- Avec une seule édition retenue, la valeur de la performance changerait.
do $$
declare
  v_row record;
  v_perf numeric;
begin
  select * into v_row
    from public.csf_ballon_dor_ranking(current_setting('csf.absa_edition')::uuid)
   where member_id = '00000000-0000-0000-0000-000000000001';

  if v_row.member_id is null then
    raise exception 'ECHEC: AB01 absent du classement';
  end if;

  v_perf := v_row.performance;
  if v_perf <> 59.3 then
    raise exception 'ECHEC: performance cumulée attendue 59.3, obtenue %', v_perf;
  end if;

  if v_row.rating < 6.0 or v_row.matches < 5 then
    raise exception 'ECHEC: note ou matchs incohérents (%, %)', v_row.rating, v_row.matches;
  end if;
end $$;

-- Sans l'Éd. 1, la performance retombe sur la seule Éd. 2 : la valeur change,
-- ce qui prouve que chaque édition de la saison pèse dans la performance.
update public.csf_season_stats
   set played = 0, wins = 0, draws = 0, losses = 0,
       goals_for = 0, goals_against = 0, goal_diff = 0, points = 0
 where season_id = '00000000-0000-0000-0000-00000000ad02'
   and participation_id = '00000000-0000-0000-0000-00000000ae02';

do $$
declare
  v_perf numeric;
begin
  select performance into v_perf
    from public.csf_ballon_dor_ranking(current_setting('csf.absa_edition')::uuid)
   where member_id = '00000000-0000-0000-0000-000000000001';

  if v_perf <> 39.8 then
    raise exception 'ECHEC: performance Éd. 2 seule attendue 39.8, obtenue %', v_perf;
  end if;
end $$;

\echo ' OK — la performance Ballon d''Or cumule les éditions du Week-end Challenge'

rollback;