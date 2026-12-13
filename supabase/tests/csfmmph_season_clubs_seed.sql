-- CSFMMPH — une saison ouverte naît avec son catalogue de clubs.
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_season_clubs_seed.sql
--
-- Vérifie que la création d'une saison remplit `csf_season_clubs`, que le
-- rattrapage fonctionne et qu'un non-gestionnaire ne peut pas le déclencher.

\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000301', 'head@seed.test'),
  ('00000000-0000-0000-0000-000000000302', 'player@seed.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000301', 'SEED_HEAD'),
  ('00000000-0000-0000-0000-000000000302', 'SEED_PLAYER')
on conflict (id) do nothing;

update public.csf_members set community_code = 'SEED-' || right(id::text, 3)
 where id in ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000302');

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000003a1', 'seed-league', 'Seed League', 'SL')
on conflict (id) do nothing;

insert into public.csf_clubs (slug, name, short_name, country, league_name, active) values
  ('seed-club-a', 'Seed Club A', 'SCA', 'Test', 'Seed League', true),
  ('seed-club-b', 'Seed Club B', 'SCB', 'Test', 'Seed League', true),
  ('seed-club-other', 'Other League Club', 'OLC', 'Test', 'Autre Ligue', true)
on conflict (slug) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000301', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000301'
    and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000301';

create temporary table t_ids (k text primary key, v uuid);

insert into t_ids
select 'format', public.csf_create_format('Seed Format', 'league_double', '{
  "version": 2,
  "kind": "league_double",
  "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
  "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
  "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
}'::jsonb, 'Format du catalogue');

insert into t_ids
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from t_ids where k = 'format')
 order by fv.version desc limit 1;

-- 1. Création : le catalogue du championnat est repris automatiquement --------

insert into t_ids
select 'season1', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000003a1', 'Saison seed 1',
  (select v from t_ids where k = 'version'), null, null, 'S1',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 8, "team_selection_enabled": true}'::jsonb);

do $$
declare
  v_clubs int;
begin
  select count(*) into v_clubs from public.csf_season_clubs
   where season_id = (select v from t_ids where k = 'season1') and active;
  if v_clubs <> 2 then
    raise exception 'ECHEC: la saison devait naître avec 2 clubs, obtenu %.', v_clubs;
  end if;
  select count(*) into v_clubs from public.csf_season_available_clubs((select v from t_ids where k = 'season1'));
  if v_clubs <> 2 then
    raise exception 'ECHEC: candidatures impossibles, % club(s) disponible(s).', v_clubs;
  end if;
end $$;

-- 2. Rattrapage d'une saison vidée ---------------------------------------------

delete from public.csf_season_clubs where season_id = (select v from t_ids where k = 'season1');

do $$
declare
  v_filled int;
begin
  v_filled := public.csf_fill_season_clubs((select v from t_ids where k = 'season1'));
  if v_filled <> 2 then
    raise exception 'ECHEC: le rattrapage devait reprendre 2 clubs, obtenu %.', v_filled;
  end if;
  if public.csf_fill_season_clubs((select v from t_ids where k = 'season1')) <> 0 then
    raise exception 'ECHEC: le rattrapage doit être idempotent.';
  end if;
end $$;

-- 3. Une nouvelle saison reprend la sélection de la précédente -----------------

delete from public.csf_season_clubs
 where season_id = (select v from t_ids where k = 'season1')
   and club_id = (select id from public.csf_clubs where slug = 'seed-club-b');

insert into t_ids
select 'season2', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000003a1', 'Saison seed 2',
  (select v from t_ids where k = 'version'), null, null, 'S2',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 8, "team_selection_enabled": true}'::jsonb);

do $$
declare
  v_clubs int;
begin
  select count(*) into v_clubs from public.csf_season_clubs
   where season_id = (select v from t_ids where k = 'season2') and active;
  if v_clubs <> 1 then
    raise exception 'ECHEC: la saison 2 devait reprendre la sélection de la saison 1 (1 club), obtenu %.', v_clubs;
  end if;
end $$;

-- 4. La candidature aboutit sur le catalogue publié ---------------------------

do $$
declare
  v_season uuid := (select v from t_ids where k = 'season2');
  v_club uuid := (select id from public.csf_clubs where slug = 'seed-club-a');
  v_app int;
begin
  perform public.csf_open_season_registration(v_season);
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000302', true);
  perform public.csf_submit_application(v_season, v_club, 'Candidature de test');
  select count(*) into v_app from public.csf_season_applications
   where season_id = v_season and member_id = '00000000-0000-0000-0000-000000000302';
  if v_app <> 1 then
    raise exception 'ECHEC: candidature non enregistrée (%).', v_app;
  end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000301';

-- 5. Un joueur sans droits ne peut pas déclencher le rattrapage ----------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000302';

do $$
begin
  begin
    perform public.csf_fill_season_clubs((select v from t_ids where k = 'season2'));
    raise exception 'ECHEC: un joueur a pu remplir le catalogue.';
  exception
    when insufficient_privilege then null;
  end;
end $$;

select 'OK — catalogue des clubs présent à la création et au rattrapage';
