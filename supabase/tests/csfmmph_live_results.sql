-- CSFMMPH — résultat provisoire (match « ouvert ») puis validation.
--
-- À exécuter depuis la racine du dépôt, sur une base locale migrée :
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_live_results.sql
--
-- Un écart lève une exception ; la sortie « OK » finale vaut validation.

\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000201', 'head@live.test'),
  ('00000000-0000-0000-0000-000000000202', 'a@live.test'),
  ('00000000-0000-0000-0000-000000000203', 'b@live.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000201', 'LIVE_HEAD'),
  ('00000000-0000-0000-0000-000000000202', 'LIVE_A'),
  ('00000000-0000-0000-0000-000000000203', 'LIVE_B')
on conflict (id) do nothing;

update public.csf_members set community_code = 'LIVE-' || right(id::text, 3)
 where id in (
   '00000000-0000-0000-0000-000000000201',
   '00000000-0000-0000-0000-000000000202',
   '00000000-0000-0000-0000-000000000203');

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000002a1', 'live-league', 'Live League', 'LL')
on conflict (id) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000201', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000201'
    and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000201';

create temporary table t_ids (k text primary key, v uuid);

insert into t_ids
select 'format', public.csf_create_format('Live Format', 'league_double', '{
  "version": 2,
  "kind": "league_double",
  "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
  "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
  "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
}'::jsonb, 'Format du résultat provisoire');

insert into t_ids
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from t_ids where k = 'format')
 order by fv.version desc limit 1;

insert into t_ids
select 'season', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000002a1', 'Saison live',
  (select v from t_ids where k = 'version'), null, null, 'L1',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

select public.csf_open_season_registration((select v from t_ids where k = 'season'));

insert into t_ids select 'pa', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season'), '00000000-0000-0000-0000-000000000202', null, null);
insert into t_ids select 'pb', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season'), '00000000-0000-0000-0000-000000000203', null, null);

select public.csf_replace_fixtures((select v from t_ids where k = 'season'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_ids where k = 'pa'),
                     'away_participation_id', (select v from t_ids where k = 'pb'), 'matchday', 1)
));

insert into t_ids select 'm', m.id from public.csf_matches m
 where m.season_id = (select v from t_ids where k = 'season');

-- 1. Score provisoire : le match passe « ouvert » et n'entre pas au classement ---

select public.csf_save_live_result((select v from t_ids where k = 'm'), 1, 0, null, null);

do $$
declare
  v_match public.csf_matches;
  v_current int;
  v_played int;
  v_points int;
begin
  select * into v_match from public.csf_matches where id = (select v from t_ids where k = 'm');
  if v_match.status <> 'live' then
    raise exception 'ECHEC: statut attendu live, obtenu %.', v_match.status;
  end if;
  select count(*) into v_current from public.csf_match_results
   where match_id = v_match.id and is_current and validated_at is null;
  if v_current <> 1 then
    raise exception 'ECHEC: résultat provisoire courant absent (%).', v_current;
  end if;
  select played, points into v_played, v_points
    from public.csf_season_standings(v_match.season_id) s
   where s.participation_id = (select v from t_ids where k = 'pa');
  if v_played <> 0 or v_points <> 0 then
    raise exception 'ECHEC: un score provisoire ne doit pas compter (joue=%, points=%).', v_played, v_points;
  end if;
end $$;

-- 2. Nouveau score provisoire : une seule version courante ----------------------

select public.csf_save_live_result((select v from t_ids where k = 'm'), 2, 1, null, null);

do $$
declare
  v_versions int;
  v_current int;
  v_score int;
  v_status text;
begin
  select count(*), count(*) filter (where is_current) into v_versions, v_current
    from public.csf_match_results where match_id = (select v from t_ids where k = 'm');
  if v_versions <> 2 or v_current <> 1 then
    raise exception 'ECHEC: versionnement incorrect (versions=%, courantes=%).', v_versions, v_current;
  end if;
  select home_score into v_score from public.csf_match_results
   where match_id = (select v from t_ids where k = 'm') and is_current;
  if v_score <> 2 then
    raise exception 'ECHEC: le score courant n''a pas été mis à jour (%).', v_score;
  end if;
  select status into v_status from public.csf_matches where id = (select v from t_ids where k = 'm');
  if v_status <> 'live' then
    raise exception 'ECHEC: le match devait rester ouvert (%).', v_status;
  end if;
end $$;

-- 3. Fin du match : validation, classement et statistiques ----------------------

select public.csf_validate_result_v2((select v from t_ids where k = 'm'));

do $$
declare
  v_status text;
  v_played int;
  v_points int;
  v_goals int;
begin
  select status into v_status from public.csf_matches where id = (select v from t_ids where k = 'm');
  if v_status <> 'validated' then
    raise exception 'ECHEC: statut attendu validated, obtenu %.', v_status;
  end if;
  select played, points, goals_for into v_played, v_points, v_goals
    from public.csf_season_standings((select v from t_ids where k = 'season')) s
   where s.participation_id = (select v from t_ids where k = 'pa');
  if v_played <> 1 or v_points <> 3 or v_goals <> 2 then
    raise exception 'ECHEC: classement non mis à jour (joue=%, points=%, buts=%).', v_played, v_points, v_goals;
  end if;
end $$;

-- 4. Un match terminé ne repasse pas « ouvert » ---------------------------------

do $$
begin
  begin
    perform public.csf_save_live_result((select v from t_ids where k = 'm'), 0, 0, null, null);
    raise exception 'ECHEC: un match terminé a accepté un score provisoire.';
  exception
    when check_violation then null;
  end;
end $$;

select 'OK — résultat provisoire et validation conformes';
