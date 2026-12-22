-- CSFMMPH — Ballon d'Or : la saison agrégée d'un nommé.
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_ballon_dor_nominee_stats.sql
--
-- Le test monte un mini-championnat (deux matchs, un seul avec relevés), puis
-- vérifie que la fonction publique renvoie exactement les totaux recalculés
-- depuis `csf_match_outcomes`. Tout est annulé à la fin.

\set ON_ERROR_STOP on

begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000701', 'head@nominee.test'),
  ('00000000-0000-0000-0000-000000000702', 'a@nominee.test'),
  ('00000000-0000-0000-0000-000000000703', 'b@nominee.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000701', 'NOMINEE_HEAD'),
  ('00000000-0000-0000-0000-000000000702', 'NOMINEE_A'),
  ('00000000-0000-0000-0000-000000000703', 'NOMINEE_B')
on conflict (id) do nothing;

update public.csf_members set community_code = 'NOM-' || right(id::text, 3)
 where id in (
   '00000000-0000-0000-0000-000000000701',
   '00000000-0000-0000-0000-000000000702',
   '00000000-0000-0000-0000-000000000703');

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000007a1', 'nominee-league', 'Nominee League', 'NL')
on conflict (id) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000701', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000701'
    and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000701';

create temporary table t_nominee (k text primary key, v uuid);

insert into t_nominee
select 'format', public.csf_create_format('Nominee Format', 'league_double', '{
  "version": 2,
  "kind": "league_double",
  "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
  "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
  "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
}'::jsonb, 'Format des nommés');

insert into t_nominee
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from t_nominee where k = 'format')
 order by fv.version desc limit 1;

insert into t_nominee
select 'season', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000007a1', 'Saison des nommés',
  (select v from t_nominee where k = 'version'), null, null, 'S1',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

select public.csf_open_season_registration((select v from t_nominee where k = 'season'));

insert into t_nominee select 'pa', public.csf_add_participant_manual(
  (select v from t_nominee where k = 'season'), '00000000-0000-0000-0000-000000000702', null, null);
insert into t_nominee select 'pb', public.csf_add_participant_manual(
  (select v from t_nominee where k = 'season'), '00000000-0000-0000-0000-000000000703', null, null);

select public.csf_replace_fixtures((select v from t_nominee where k = 'season'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_nominee where k = 'pa'),
                     'away_participation_id', (select v from t_nominee where k = 'pb'), 'matchday', 1),
  jsonb_build_object('home_participation_id', (select v from t_nominee where k = 'pb'),
                     'away_participation_id', (select v from t_nominee where k = 'pa'), 'matchday', 2)
));

-- Match 1 : A reçoit B et gagne 3-1, avec relevés. Match 2 : 0-0, sans relevé.
insert into t_nominee select 'm1', m.id from public.csf_matches m
 where m.season_id = (select v from t_nominee where k = 'season')
   and m.home_participation_id = (select v from t_nominee where k = 'pa');
insert into t_nominee select 'm2', m.id from public.csf_matches m
 where m.season_id = (select v from t_nominee where k = 'season')
   and m.home_participation_id = (select v from t_nominee where k = 'pb');

select public.csf_submit_result_v2((select v from t_nominee where k = 'm1'), 3, 1, null, null, null);
select public.csf_validate_result_v2((select v from t_nominee where k = 'm1'));
select public.csf_submit_result_v2((select v from t_nominee where k = 'm2'), 0, 0, null, null, null);
select public.csf_validate_result_v2((select v from t_nominee where k = 'm2'));

select public.csf_set_match_stats((select v from t_nominee where k = 'm1'), '{
  "homeShots": 14, "homeShotsOnTarget": 6, "homePossession": 58, "homePassAccuracy": 84,
  "awayShots": 8, "awayShotsOnTarget": 3, "awayPossession": 42, "awayPassAccuracy": 76
}'::jsonb);

reset role;
select set_config('csf.test_nominee_season', (select v::text from t_nominee where k = 'season'), false);

-- 1. Lecture publique : l'appelant anonyme obtient les mêmes totaux -------------

set role anon;
do $$
declare
  v_payload jsonb;
  v_a jsonb;
  v_b jsonb;
  v_expected int;
begin
  v_payload := public.csf_ballon_dor_candidate_stats(
    array[current_setting('csf.test_nominee_season')::uuid],
    array['00000000-0000-0000-0000-000000000702'::uuid,
          '00000000-0000-0000-0000-000000000703'::uuid]);

  if jsonb_array_length(v_payload) <> 2 then
    raise exception 'ECHEC: deux nommés attendus (reçu %)', jsonb_array_length(v_payload);
  end if;

  select value into v_a from jsonb_array_elements(v_payload) where value ->> 'memberId' = '00000000-0000-0000-0000-000000000702';
  select value into v_b from jsonb_array_elements(v_payload) where value ->> 'memberId' = '00000000-0000-0000-0000-000000000703';

  if (v_a ->> 'matches')::int <> 2 or (v_a ->> 'wins')::int <> 1
     or (v_a ->> 'draws')::int <> 1 or (v_a ->> 'losses')::int <> 0
     or (v_a ->> 'goalsFor')::int <> 3 or (v_a ->> 'goalsAgainst')::int <> 1
     or (v_a ->> 'cleanSheets')::int <> 1 or (v_a ->> 'competitions')::int <> 1 then
    raise exception 'ECHEC: bilan de A incohérent (%)', v_a;
  end if;

  if (v_b ->> 'matches')::int <> 2 or (v_b ->> 'wins')::int <> 0
     or (v_b ->> 'draws')::int <> 1 or (v_b ->> 'losses')::int <> 1
     or (v_b ->> 'goalsFor')::int <> 1 or (v_b ->> 'goalsAgainst')::int <> 3
     or (v_b ->> 'cleanSheets')::int <> 1 then
    raise exception 'ECHEC: bilan de B incohérent (%)', v_b;
  end if;

  -- Les moyennes de relevés prennent le bon camp et ignorent le match sans relevé.
  if (v_a ->> 'shotsOnTarget')::numeric <> 6
     or (v_a ->> 'possession')::int <> 58
     or (v_a ->> 'passAccuracy')::int <> 84 then
    raise exception 'ECHEC: relevés de A incohérents (%)', v_a;
  end if;

  if (v_b ->> 'shotsOnTarget')::numeric <> 3
     or (v_b ->> 'possession')::int <> 42
     or (v_b ->> 'passAccuracy')::int <> 76 then
    raise exception 'ECHEC: relevés de B incohérents (%)', v_b;
  end if;

  -- Les totaux correspondent au recalcul direct depuis les résultats validés.
  select count(*)::int into v_expected
    from public.csf_match_outcomes o
    join public.csf_participations p on p.id = o.participation_id
   where p.member_id = '00000000-0000-0000-0000-000000000702';
  if (v_a ->> 'matches')::int <> v_expected then
    raise exception 'ECHEC: matchs joués par A (%) au lieu de %', v_a ->> 'matches', v_expected;
  end if;
end $$;
reset role;

-- 2. Périmètre vide : tableau vide, jamais une erreur ---------------------------

do $$
begin
  if public.csf_ballon_dor_candidate_stats(array[]::uuid[], array['00000000-0000-0000-0000-000000000702'::uuid]) <> '[]'::jsonb then
    raise exception 'ECHEC: un périmètre de saisons vide doit renvoyer un tableau vide';
  end if;
  if public.csf_ballon_dor_candidate_stats(
       array['00000000-0000-0000-0000-000000000000'::uuid],
       array['00000000-0000-0000-0000-000000000702'::uuid]) <> '[]'::jsonb then
    raise exception 'ECHEC: une saison hors périmètre doit renvoyer un tableau vide';
  end if;
  if public.csf_ballon_dor_candidate_stats(
       array[current_setting('csf.test_nominee_season')::uuid], array[]::uuid[]) <> '[]'::jsonb then
    raise exception 'ECHEC: une liste de nommés vide doit renvoyer un tableau vide';
  end if;
end $$;

select ' OK — Ballon d''Or : statistiques de saison des nommés' as result;

rollback;
