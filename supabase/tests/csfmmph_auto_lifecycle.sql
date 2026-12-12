-- CSFMMPH — cycle automatique : remplacement de player et clôture automatique.
--
-- À exécuter depuis la racine du dépôt, sur une base locale migrée :
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_auto_lifecycle.sql
--
-- Un écart lève une exception ; la sortie « OK » finale vaut validation.

\set ON_ERROR_STOP on

-- Jeu de données -------------------------------------------------------------

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000101', 'head@auto.test'),
  ('00000000-0000-0000-0000-000000000102', 'p1@auto.test'),
  ('00000000-0000-0000-0000-000000000103', 'p2@auto.test'),
  ('00000000-0000-0000-0000-000000000104', 'p3@auto.test'),
  ('00000000-0000-0000-0000-000000000105', 'p4@auto.test'),
  ('00000000-0000-0000-0000-000000000106', 'p5@auto.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000101', 'AUTO_HEAD'),
  ('00000000-0000-0000-0000-000000000102', 'AUTO_P1'),
  ('00000000-0000-0000-0000-000000000103', 'AUTO_P2'),
  ('00000000-0000-0000-0000-000000000104', 'AUTO_P3'),
  ('00000000-0000-0000-0000-000000000105', 'AUTO_P4'),
  ('00000000-0000-0000-0000-000000000106', 'AUTO_P5')
on conflict (id) do nothing;

update public.csf_members set community_code = 'AUTO-' || right(id::text, 3)
 where id in (
   '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000102',
   '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000104',
   '00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-000000000106');

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000001a1', 'auto-league', 'Auto League', 'AL'),
  ('00000000-0000-0000-0000-0000000001a2', 'auto-league-b', 'Auto League B', 'ALB')
on conflict (id) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000101', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000101'
    and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';

create temporary table t_ids (k text primary key, v uuid);

insert into t_ids
select 'format', public.csf_create_format('Auto League', 'league_double', '{
  "version": 2,
  "kind": "league_double",
  "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
  "tiebreakers": ["points", "h2h", "goal_diff", "goals_for", "wins"],
  "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
}'::jsonb, 'Format du cycle');

insert into t_ids
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from t_ids where k = 'format')
 order by fv.version desc limit 1;

insert into t_ids
select 'season1', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000001a1', 'Saison 1',
  (select v from t_ids where k = 'version'), null, null, 'E1',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "h2h", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 4}'::jsonb);

select public.csf_open_season_registration((select v from t_ids where k = 'season1'));

insert into t_ids select 'p1', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season1'), '00000000-0000-0000-0000-000000000102', null, null);
insert into t_ids select 'p2', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season1'), '00000000-0000-0000-0000-000000000103', null, null);
insert into t_ids select 'p3', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season1'), '00000000-0000-0000-0000-000000000104', null, null);
insert into t_ids select 'p4', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season1'), '00000000-0000-0000-0000-000000000105', null, null);

select public.csf_replace_fixtures((select v from t_ids where k = 'season1'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_ids where k = 'p1'),
                     'away_participation_id', (select v from t_ids where k = 'p2'), 'matchday', 1),
  jsonb_build_object('home_participation_id', (select v from t_ids where k = 'p3'),
                     'away_participation_id', (select v from t_ids where k = 'p4'), 'matchday', 1)
));

insert into t_ids select 'm1', m.id
  from public.csf_matches m
 where m.season_id = (select v from t_ids where k = 'season1')
   and m.home_participation_id = (select v from t_ids where k = 'p1');
insert into t_ids select 'm2', m.id
  from public.csf_matches m
 where m.season_id = (select v from t_ids where k = 'season1')
   and m.id <> (select v from t_ids where k = 'm1');

select public.csf_submit_result_v2((select v from t_ids where k = 'm1'), 2, 0, null, null);
select public.csf_validate_result_v2((select v from t_ids where k = 'm1'));

-- 1. Remplacement d'un player : la participation garde son équipe et ses stats -

select public.csf_replace_participant(
  (select v from t_ids where k = 'p1'),
  '00000000-0000-0000-0000-000000000106',
  'Le player quitte la compétition');

do $$
declare
  v_participation uuid := (select v from t_ids where k = 'p1');
  v_member uuid;
  v_played int;
  v_wins int;
  v_matches int;
begin
  select member_id into v_member from public.csf_participations where id = v_participation;
  if v_member is distinct from '00000000-0000-0000-0000-000000000106' then
    raise exception 'ECHEC: le player entrant n''a pas repris la participation.';
  end if;
  select played, wins into v_played, v_wins
    from public.csf_participation_stats where participation_id = v_participation;
  if v_played is distinct from 1 or v_wins is distinct from 1 then
    raise exception 'ECHEC: statistiques perdues au remplacement (joue=%, gagne=%).', v_played, v_wins;
  end if;
  select count(*) into v_matches from public.csf_matches
   where home_participation_id = v_participation or away_participation_id = v_participation;
  if v_matches <> 1 then
    raise exception 'ECHEC: matchs de l''équipe perdus (%).', v_matches;
  end if;
  if not exists (
    select 1 from public.csf_audit_logs
    where action = 'participation.replace' and entity_id = v_participation::text
  ) then
    raise exception 'ECHEC: remplacement non journalisé.';
  end if;
end $$;

-- Un player déjà engagé ne peut pas reprendre la place -----------------------

do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.csf_replace_participant(
      (select v from t_ids where k = 'p1'),
      '00000000-0000-0000-0000-000000000103', 'Doublon');
  exception when unique_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'ECHEC: un player déjà présent a pu reprendre une équipe.';
  end if;
end $$;

-- 2. Clôture automatique dès le dernier match validé --------------------------

select public.csf_submit_result_v2((select v from t_ids where k = 'm2'), 1, 1, null, null);
select public.csf_validate_result_v2((select v from t_ids where k = 'm2'));

do $$
declare
  v_closed boolean;
  v_status text;
  v_champion uuid;
begin
  select public.csf_auto_close_if_complete((select v from t_ids where k = 'season1')) into v_closed;
  if v_closed is not true then
    raise exception 'ECHEC: la saison complète ne s''est pas clôturée.';
  end if;
  select status, champion_participation_id into v_status, v_champion
    from public.csf_seasons where id = (select v from t_ids where k = 'season1');
  if v_status <> 'archived' or v_champion is null then
    raise exception 'ECHEC: saison non archivée ou sans champion (%).', v_status;
  end if;
  if public.csf_auto_close_if_complete((select v from t_ids where k = 'season1')) is not false then
    raise exception 'ECHEC: la clôture automatique doit être idempotente.';
  end if;
end $$;

-- Une saison avec un match ouvert ne se clôture pas ---------------------------

insert into t_ids
select 'seasonb', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000001a2', 'Saison B1',
  (select v from t_ids where k = 'version'), null, null, 'B1',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points"], 
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

select public.csf_open_season_registration((select v from t_ids where k = 'seasonb'));

insert into t_ids select 'b1', public.csf_add_participant_manual(
  (select v from t_ids where k = 'seasonb'), '00000000-0000-0000-0000-000000000102', null, null);
insert into t_ids select 'b2', public.csf_add_participant_manual(
  (select v from t_ids where k = 'seasonb'), '00000000-0000-0000-0000-000000000103', null, null);

select public.csf_replace_fixtures((select v from t_ids where k = 'seasonb'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_ids where k = 'b1'),
                     'away_participation_id', (select v from t_ids where k = 'b2'), 'matchday', 1)
));

do $$
declare
  v_closed boolean;
begin
  select public.csf_auto_close_if_complete((select v from t_ids where k = 'seasonb')) into v_closed;
  if v_closed then
    raise exception 'ECHEC: clôture alors qu''un match reste ouvert.';
  end if;
end $$;

-- 3. Une nouvelle saison clôture la précédente --------------------------------

do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.csf_create_season_v2(
      '00000000-0000-0000-0000-0000000001a2', 'Saison B2',
      (select v from t_ids where k = 'version'), null, null, 'B2', null,
      '{"min_participants": 2, "max_participants": 2}'::jsonb);
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'ECHEC: création autorisée malgré un match ouvert.';
  end if;
end $$;

insert into t_ids select 'mb', m.id
  from public.csf_matches m
 where m.season_id = (select v from t_ids where k = 'seasonb') limit 1;

select public.csf_submit_result_v2((select v from t_ids where k = 'mb'), 3, 1, null, null);
select public.csf_validate_result_v2((select v from t_ids where k = 'mb'));

insert into t_ids
select 'seasonb2', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000001a2', 'Saison B2',
  (select v from t_ids where k = 'version'), null, null, 'B2', null,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

do $$
declare
  v_status text;
begin
  select status into v_status from public.csf_seasons where id = (select v from t_ids where k = 'seasonb');
  if v_status <> 'archived' then
    raise exception 'ECHEC: la saison précédente n''a pas été clôturée (%).', v_status;
  end if;
end $$;

-- Le remplacement reste interdit sur une saison clôturée ----------------------

do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.csf_replace_participant(
      (select v from t_ids where k = 'b1'),
      '00000000-0000-0000-0000-000000000106', 'Trop tard');
  exception when check_violation or restrict_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'ECHEC: remplacement autorisé sur une saison archivée.';
  end if;
end $$;

-- 4. Correction d'un résultat sur une saison clôturée -------------------------
-- Un ADM de championnat peut corriger tant que la saison suivante n'est pas lancée.

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
select public.csf_grant_role('00000000-0000-0000-0000-000000000104', 'council', null, 'Entrée au conseil');
select public.csf_grant_role(
  '00000000-0000-0000-0000-000000000104', 'championship',
  '00000000-0000-0000-0000-0000000001a1', 'Gestion du championnat');

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000104';
select public.csf_correct_result_v2((select v from t_ids where k = 'm1'), 0, 3, 'Score inversé');

do $$
declare
  v_champion uuid;
  v_revisions int;
begin
  select champion_participation_id into v_champion
    from public.csf_seasons where id = (select v from t_ids where k = 'season1');
  if v_champion is distinct from (select v from t_ids where k = 'p2') then
    raise exception 'ECHEC: le champion n''a pas suivi la correction.';
  end if;
  select count(*) into v_revisions
    from public.csf_season_archive_revisions
   where season_id = (select v from t_ids where k = 'season1');
  if v_revisions < 1 then
    raise exception 'ECHEC: la correction n''a pas créé de révision d''archive (%).', v_revisions;
  end if;
  if (select "position" from public.csf_season_standings((select v from t_ids where k = 'season1')) st
       where st.participation_id = (select v from t_ids where k = 'p2')) <> 1 then
    raise exception 'ECHEC: le classement n''a pas été recalculé.';
  end if;
end $$;

-- La correction rafraîchit les qualifiés de la Ligue des Champions -------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
insert into public.csf_championships (id, slug, name, short_name)
values ('00000000-0000-0000-0000-0000000001a3', 'auto-cl', 'Ligue des Champions auto', 'CL')
on conflict (id) do nothing;
insert into t_ids select 'champ_cl', '00000000-0000-0000-0000-0000000001a3'::uuid;
insert into t_ids select 'season_cl', public.csf_create_season_v2(
  (select v from t_ids where k = 'champ_cl'), 'CL auto',
  (select v from t_ids where k = 'version'), null, null, 'CL',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);
select public.csf_open_season_registration((select v from t_ids where k = 'season_cl'));
insert into public.csf_championship_qualification_rules
  (source_championship_id, position_from, position_to, qualification_type, target_championship_id)
values ('00000000-0000-0000-0000-0000000001a1', 1, 1, 'direct',
        (select v from t_ids where k = 'champ_cl'));

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000104';
select public.csf_correct_result_v2((select v from t_ids where k = 'm1'), 5, 0, 'Retour au score initial');
select public.csf_correct_result_v2((select v from t_ids where k = 'm1'), 0, 3, 'Score inversé à nouveau');

do $$
declare
  v_rows int;
  v_member uuid;
begin
  select count(*) into v_rows
  from public.csf_participations p
  where p.season_id = (select v from t_ids where k = 'season_cl');
  if v_rows <> 1 then
    raise exception 'ECHEC: la Ligue des Champions devrait contenir 1 qualifié (%).', v_rows;
  end if;
  select p.member_id into v_member
  from public.csf_participations p
  where p.season_id = (select v from t_ids where k = 'season_cl');
  if v_member <> '00000000-0000-0000-0000-000000000103' then
    raise exception 'ECHEC: le qualifié ne suit pas le nouveau champion.';
  end if;
end $$;

-- Une fois la saison suivante lancée, la correction est refusée -----------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000101';
insert into t_ids
select 'season1b', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000001a1', 'Saison 2',
  (select v from t_ids where k = 'version'), null, null, 'E2',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

select public.csf_open_season_registration((select v from t_ids where k = 'season1b'));
insert into t_ids select 's2a', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season1b'), '00000000-0000-0000-0000-000000000102', null, null);
insert into t_ids select 's2b', public.csf_add_participant_manual(
  (select v from t_ids where k = 'season1b'), '00000000-0000-0000-0000-000000000103', null, null);
select public.csf_replace_fixtures((select v from t_ids where k = 'season1b'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_ids where k = 's2a'),
                     'away_participation_id', (select v from t_ids where k = 's2b'), 'matchday', 1)
));

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000104';
do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.csf_correct_result_v2(
      (select v from t_ids where k = 'm1'), 1, 0, 'Trop tard');
  exception when restrict_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'ECHEC: correction autorisée alors que la saison suivante est lancée.';
  end if;
end $$;

-- Un player sans rôle ne peut pas corriger -------------------------------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000103';
do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.csf_correct_result_v2(
      (select v from t_ids where k = 'm1'), 5, 0, 'Sans droits');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'ECHEC: un player sans rôle a pu corriger un résultat.';
  end if;
end $$;

select 'OK' as resultat;
