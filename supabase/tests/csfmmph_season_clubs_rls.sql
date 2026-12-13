-- CSFMMPH — lecture anonyme du catalogue de clubs.
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_season_clubs_rls.sql
--
-- La page de candidature est servie avec la clé anonyme : la politique RLS de
-- `csf_season_clubs` doit être évaluable par le rôle `anon`.

\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000311', 'rls-head@seed.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000311', 'RLS_HEAD')
on conflict (id) do nothing;

update public.csf_members set community_code = 'RLS-311'
 where id = '00000000-0000-0000-0000-000000000311';

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000003b1', 'rls-league', 'RLS League', 'RL')
on conflict (id) do nothing;

insert into public.csf_clubs (slug, name, short_name, country, league_name, active) values
  ('rls-club-a', 'RLS Club A', 'RCA', 'Test', 'RLS League', true)
on conflict (slug) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000311', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000311'
    and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000311';

create temporary table r_ids (k text primary key, v uuid);

insert into r_ids
select 'format', public.csf_create_format('RLS Format', 'league_double', '{
  "version": 2,
  "kind": "league_double",
  "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
  "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
  "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
}'::jsonb, 'Format RLS');

insert into r_ids
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from r_ids where k = 'format')
 order by fv.version desc limit 1;

insert into r_ids
select 'season', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000003b1', 'Saison RLS',
  (select v from r_ids where k = 'version'), null, null, 'R1',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 8, "team_selection_enabled": true}'::jsonb);

update public.csf_seasons set status = 'registration'
 where id = (select v from r_ids where k = 'season');

select set_config('csf_test.season', (select v::text from r_ids where k = 'season'), false);

begin;

set local role anon;

do $$
declare
  v_clubs int;
begin
  select count(*) into v_clubs
    from public.csf_season_clubs
   where season_id = current_setting('csf_test.season')::uuid and active;
  if v_clubs <> 1 then
    raise exception 'ECHEC: lecture anonyme du catalogue — 1 club attendu, obtenu %.', v_clubs;
  end if;
end $$;

rollback;

select 'OK — lecture anonyme du catalogue de clubs';
