-- CSFMMPH — statistiques avancées d'un match.
--
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_match_stats.sql
--
-- Vérifie la saisie réservée au gestionnaire, les contrôles de cohérence,
-- la lecture publique et le retrait des relevés.

\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000301', 'head@stats.test'),
  ('00000000-0000-0000-0000-000000000302', 'a@stats.test'),
  ('00000000-0000-0000-0000-000000000303', 'b@stats.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000301', 'STATS_HEAD'),
  ('00000000-0000-0000-0000-000000000302', 'STATS_A'),
  ('00000000-0000-0000-0000-000000000303', 'STATS_B')
on conflict (id) do nothing;

update public.csf_members set community_code = 'STAT-' || right(id::text, 3)
 where id in (
   '00000000-0000-0000-0000-000000000301',
   '00000000-0000-0000-0000-000000000302',
   '00000000-0000-0000-0000-000000000303');

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000003a1', 'stats-league', 'Stats League', 'SL')
on conflict (id) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000301', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000301'
    and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000301';

create temporary table t_stats (k text primary key, v uuid);

insert into t_stats
select 'format', public.csf_create_format('Stats Format', 'league_double', '{
  "version": 2,
  "kind": "league_double",
  "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
  "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
  "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
}'::jsonb, 'Format des statistiques');

insert into t_stats
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from t_stats where k = 'format')
 order by fv.version desc limit 1;

insert into t_stats
select 'season', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000003a1', 'Saison statistiques',
  (select v from t_stats where k = 'version'), null, null, 'S1',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

select public.csf_open_season_registration((select v from t_stats where k = 'season'));

insert into t_stats select 'pa', public.csf_add_participant_manual(
  (select v from t_stats where k = 'season'), '00000000-0000-0000-0000-000000000302', null, null);
insert into t_stats select 'pb', public.csf_add_participant_manual(
  (select v from t_stats where k = 'season'), '00000000-0000-0000-0000-000000000303', null, null);

select public.csf_replace_fixtures((select v from t_stats where k = 'season'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_stats where k = 'pa'),
                     'away_participation_id', (select v from t_stats where k = 'pb'), 'matchday', 1)
));

insert into t_stats select 'm', m.id from public.csf_matches m
 where m.season_id = (select v from t_stats where k = 'season');

select public.csf_submit_result_v2((select v from t_stats where k = 'm'), 2, 1, null, null, null);
select public.csf_validate_result_v2((select v from t_stats where k = 'm'));

-- 1. Un player sans délégation ne saisit pas de statistiques --------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000302', false);
do $$
begin
  begin
    perform public.csf_set_match_stats((select v from t_stats where k = 'm'), '{"homeShots": 12}'::jsonb);
    raise exception 'ECHEC: un player sans délégation a pu saisir des statistiques';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2. Le gestionnaire saisit, la lecture est publique ---------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000301', false);
select public.csf_set_match_stats((select v from t_stats where k = 'm'), '{
  "homeShots": 14, "homeShotsOnTarget": 6, "homePossession": 58, "homePassAccuracy": 84,
  "homeFouls": 9, "homeOffsides": 2,
  "awayShots": 8, "awayShotsOnTarget": 3, "awayPossession": 42, "awayPassAccuracy": 76,
  "awayFouls": 12, "awayOffsides": 4
}'::jsonb);

do $$
declare
  v_row public.csf_match_stats;
begin
  select * into v_row from public.csf_match_stats where match_id = (select v from t_stats where k = 'm');
  if v_row.home_shots <> 14 or v_row.home_shots_on_target <> 6 or v_row.away_possession <> 42 then
    raise exception 'ECHEC: relevés non enregistrés (%).', row_to_json(v_row);
  end if;
  if v_row.entered_by is distinct from '00000000-0000-0000-0000-000000000301'::uuid then
    raise exception 'ECHEC: auteur du relevé non conservé.';
  end if;
end $$;

select set_config('csf.test_match', (select v::text from t_stats where k = 'm'), false);

set role anon;
do $$
declare
  v_count int;
begin
  select count(*) into v_count from public.csf_match_stats
   where match_id = current_setting('csf.test_match')::uuid;
  if v_count <> 1 then
    raise exception 'ECHEC: les statistiques doivent être lisibles publiquement (%).', v_count;
  end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000301', false);

-- 3. Contrôles de cohérence ----------------------------------------------------

do $$
begin
  begin
    perform public.csf_set_match_stats((select v from t_stats where k = 'm'),
      '{"homePossession": 60, "awayPossession": 30}'::jsonb);
    raise exception 'ECHEC: une possession totale de 90 %% a été acceptée';
  exception when check_violation then null;
  end;
  begin
    perform public.csf_set_match_stats((select v from t_stats where k = 'm'),
      '{"homeShots": 5, "homeShotsOnTarget": 9}'::jsonb);
    raise exception 'ECHEC: plus de tirs cadrés que de tirs accepté';
  exception when check_violation then null;
  end;
end $$;

-- 4. La saisie est un upsert ----------------------------------------------------

select public.csf_set_match_stats((select v from t_stats where k = 'm'), '{
  "homeShots": 20, "homeShotsOnTarget": 9, "homePossession": 65, "homePassAccuracy": 88,
  "homeFouls": 7, "homeOffsides": 1,
  "awayShots": 4, "awayShotsOnTarget": 1, "awayPossession": 35, "awayPassAccuracy": 71,
  "awayFouls": 15, "awayOffsides": 5
}'::jsonb);

do $$
declare
  v_count int;
  v_shots int;
begin
  select count(*), max(home_shots) into v_count, v_shots
    from public.csf_match_stats where match_id = (select v from t_stats where k = 'm');
  if v_count <> 1 or v_shots <> 20 then
    raise exception 'ECHEC: upsert incorrect (lignes=%, tirs=%).', v_count, v_shots;
  end if;
end $$;

-- 5. Le retrait supprime la ligne ----------------------------------------------

select public.csf_clear_match_stats((select v from t_stats where k = 'm'));

do $$
declare
  v_count int;
begin
  select count(*) into v_count from public.csf_match_stats
   where match_id = (select v from t_stats where k = 'm');
  if v_count <> 0 then
    raise exception 'ECHEC: les statistiques n''ont pas été retirées (%).', v_count;
  end if;
end $$;

\echo ' OK — statistiques de match : saisie, contrôles, lecture publique et retrait'
