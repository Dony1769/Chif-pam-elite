-- CSFMMPH — Ligue des Champions : plan de groupes et ordre de départage.
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_champions_league.sql

\set ON_ERROR_STOP on

-- 1. Le plan accepte le repêchage des meilleurs troisièmes ---------------------

select public.csf_validate_format_plan('{
  "phases": [
    {"code": "groupes", "type": "group", "groups": 6, "qualifiers_per_group": 2, "best_thirds": 4},
    {"code": "phase_finale", "type": "knockout", "source": "groupes"}
  ]
}'::jsonb);
select 'OK — plan 6 groupes + 4 meilleurs troisièmes accepté';

do $$
begin
  begin
    perform public.csf_validate_format_plan('{
      "phases": [
        {"code": "groupes", "type": "group", "groups": 6, "qualifiers_per_group": 2, "best_thirds": 3}
      ]
    }'::jsonb);
    raise exception 'ECHEC: repêchage non puissance de 2 accepté.';
  exception when check_violation then
    null;
  end;
end $$;
select 'OK — repêchage incohérent refusé';

-- 2. Classement : la confrontation directe passe avant la différence de buts ---

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000401', 'cl1@test.local'),
  ('00000000-0000-0000-0000-000000000402', 'cl2@test.local'),
  ('00000000-0000-0000-0000-000000000403', 'cl3@test.local'),
  ('00000000-0000-0000-0000-000000000404', 'cl4@test.local')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname, community_code) values
  ('00000000-0000-0000-0000-000000000401', 'CL_P1', 'CL-401'),
  ('00000000-0000-0000-0000-000000000402', 'CL_P2', 'CL-402'),
  ('00000000-0000-0000-0000-000000000403', 'CL_P3', 'CL-403'),
  ('00000000-0000-0000-0000-000000000404', 'CL_P4', 'CL-404')
on conflict (id) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000401', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000401' and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000401';

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000004b1', 'cl-test', 'Champions Test', 'CT')
on conflict (id) do nothing;

create temporary table cl_ids (k text primary key, v uuid);

insert into cl_ids
select 'format', public.csf_create_format('Champions Test', 'groups_knockout', '{
  "groups": 2, "qualifiers_per_group": 1, "best_thirds": 0,
  "points_win": 3, "points_draw": 1, "points_loss": 0
}'::jsonb, 'Format de test Ligue des Champions');

insert into cl_ids
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from cl_ids where k = 'format')
 order by fv.version desc limit 1;

insert into cl_ids
select 'season', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000004b1', 'Saison Champions Test',
  (select v from cl_ids where k = 'version'), null, null, 'CLT',
  '{
    "version": 2, "kind": "custom", "cycle_kind": "groups_knockout",
    "points_win": 3, "points_draw": 1, "points_loss": 0,
    "tiebreakers": ["points","h2h","h2h_diff","goal_diff","wins","goals_for","fewest_conceded"],
    "phases": [
      {"code": "groupes", "name": "Phase de groupes", "type": "group", "groups": 2, "qualifiers_per_group": 1, "best_thirds": 0},
      {"code": "phase_finale", "name": "Phase finale", "type": "knockout", "source": "groupes"}
    ]
  }'::jsonb,
  '{"min_participants": 4, "max_participants": 4, "team_selection_enabled": false}'::jsonb);

insert into cl_ids
select 'phase', p.id from public.csf_season_phases p
 where p.season_id = (select v from cl_ids where k = 'season') and p.phase_type = 'group';

insert into public.csf_participations (id, season_id, member_id, display_name, status) values
  ('00000000-0000-0000-0000-0000000004c1', (select v from cl_ids where k = 'season'), '00000000-0000-0000-0000-000000000401', 'CL_P1', 'active'),
  ('00000000-0000-0000-0000-0000000004c2', (select v from cl_ids where k = 'season'), '00000000-0000-0000-0000-000000000402', 'CL_P2', 'active'),
  ('00000000-0000-0000-0000-0000000004c3', (select v from cl_ids where k = 'season'), '00000000-0000-0000-0000-000000000403', 'CL_P3', 'active'),
  ('00000000-0000-0000-0000-0000000004c4', (select v from cl_ids where k = 'season'), '00000000-0000-0000-0000-000000000404', 'CL_P4', 'active')
on conflict (id) do nothing;

select public.csf_set_phase_groups(
  (select v from cl_ids where k = 'phase'),
  '[{"code": "Groupe A", "name": "Groupe A"}]'::jsonb
);

select public.csf_set_phase_entries(
  (select v from cl_ids where k = 'phase'),
  '[
    {"participation_id": "00000000-0000-0000-0000-0000000004c1", "group_code": "Groupe A", "seed": 1},
    {"participation_id": "00000000-0000-0000-0000-0000000004c2", "group_code": "Groupe A", "seed": 2},
    {"participation_id": "00000000-0000-0000-0000-0000000004c3", "group_code": "Groupe A", "seed": 3},
    {"participation_id": "00000000-0000-0000-0000-0000000004c4", "group_code": "Groupe A", "seed": 4}
  ]'::jsonb
);

select public.csf_generate_phase_fixtures(
  (select v from cl_ids where k = 'phase'),
  '[
    {"home_participation_id": "00000000-0000-0000-0000-0000000004c1", "away_participation_id": "00000000-0000-0000-0000-0000000004c2", "group_code": "Groupe A", "round_label": "Journée 1", "matchday": 1},
    {"home_participation_id": "00000000-0000-0000-0000-0000000004c3", "away_participation_id": "00000000-0000-0000-0000-0000000004c4", "group_code": "Groupe A", "round_label": "Journée 1", "matchday": 1},
    {"home_participation_id": "00000000-0000-0000-0000-0000000004c1", "away_participation_id": "00000000-0000-0000-0000-0000000004c3", "group_code": "Groupe A", "round_label": "Journée 2", "matchday": 2},
    {"home_participation_id": "00000000-0000-0000-0000-0000000004c2", "away_participation_id": "00000000-0000-0000-0000-0000000004c4", "group_code": "Groupe A", "round_label": "Journée 2", "matchday": 2},
    {"home_participation_id": "00000000-0000-0000-0000-0000000004c1", "away_participation_id": "00000000-0000-0000-0000-0000000004c4", "group_code": "Groupe A", "round_label": "Journée 3", "matchday": 3},
    {"home_participation_id": "00000000-0000-0000-0000-0000000004c2", "away_participation_id": "00000000-0000-0000-0000-0000000004c3", "group_code": "Groupe A", "round_label": "Journée 3", "matchday": 3}
  ]'::jsonb
);

-- P1 bat P2 (1-0) et P4 (1-0), s'incline face à P3 ; P2 écrase P3 et P4.
create temporary table cl_scores (home uuid, away uuid, hs int, gas int);

insert into cl_scores values
  ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004c2', 1, 0),
  ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004c3', 0, 1),
  ('00000000-0000-0000-0000-0000000004c1', '00000000-0000-0000-0000-0000000004c4', 1, 0),
  ('00000000-0000-0000-0000-0000000004c2', '00000000-0000-0000-0000-0000000004c3', 5, 0),
  ('00000000-0000-0000-0000-0000000004c2', '00000000-0000-0000-0000-0000000004c4', 5, 0),
  ('00000000-0000-0000-0000-0000000004c3', '00000000-0000-0000-0000-0000000004c4', 1, 1);

insert into public.csf_match_results (match_id, version, home_score, away_score, is_current, validated_at)
select m.id, 1, sc.hs, sc.gas, true, now()
from public.csf_matches m
join cl_scores sc
  on sc.home = m.home_participation_id and sc.away = m.away_participation_id
where m.phase_id = (select v from cl_ids where k = 'phase');

update public.csf_matches
   set status = 'validated'
 where phase_id = (select v from cl_ids where k = 'phase');

do $$
declare
  v_rows record;
  v_order text[] := array[]::text[];
begin
  for v_rows in
    select s."position", s.nickname
    from public.csf_phase_standings((select v from cl_ids where k = 'phase')) s
    order by s."position"
  loop
    v_order := array_append(v_order, v_rows.nickname);
  end loop;

  -- P1 et P2 à 6 points : P1 gagne la confrontation directe (1-0) malgré
  -- une différence de buts très inférieure (+1 contre +9).
  if v_order[1] <> 'CL_P1' or v_order[2] <> 'CL_P2' then
    raise exception 'ECHEC: départage incorrect (%)', array_to_string(v_order, ' > ');
  end if;
end $$;

select 'OK — confrontation directe prioritaire sur la différence de buts';
