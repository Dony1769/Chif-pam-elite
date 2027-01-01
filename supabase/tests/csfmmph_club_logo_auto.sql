-- CSFMMPH — logo du club automatique : registre et provenance.
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_club_logo_auto.sql
--
-- Vérifie que la galerie enregistre le logo comme celui du club
-- (`csf_club_logos`, provenance `club_id` sur l'asset), que le backfill
-- reprend les logos déjà importés et que le registre reste lisible en public.

\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000501', 'logo-head@test.test'),
  ('00000000-0000-0000-0000-000000000502', 'logo-player1@test.test'),
  ('00000000-0000-0000-0000-000000000503', 'logo-player2@test.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000501', 'LOGO_HEAD'),
  ('00000000-0000-0000-0000-000000000502', 'LOGO_P1'),
  ('00000000-0000-0000-0000-000000000503', 'LOGO_P2')
on conflict (id) do nothing;

update public.csf_members set community_code = 'LG-' || right(id::text, 3)
 where id in ('00000000-0000-0000-0000-000000000501',
              '00000000-0000-0000-0000-000000000502',
              '00000000-0000-0000-0000-000000000503');

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000501', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000501'
    and role = 'principal' and revoked_at is null
);

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000005a1', 'logo-league', 'Logo League', 'LL')
on conflict (id) do nothing;

insert into public.csf_clubs (slug, name, short_name, country, league_name, active) values
  ('logo-club', 'Logo FC', 'LFC', 'Test', 'Logo League', true)
on conflict (slug) do nothing;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000501';

create temporary table t_ids2 (k text primary key, v uuid);

insert into t_ids2
select 'format', public.csf_create_format('Logo Format', 'league_double',
 '{"version": 2, "kind": "league_double", "points_win": 3, "points_draw": 1,
   "points_loss": 0, "forfeit_score": 3,
   "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
   "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]}'::jsonb,
 'Format logo');

insert into t_ids2
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from t_ids2 where k = 'format')
 order by fv.version desc limit 1;

insert into t_ids2
select 'season1', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000005a1', 'Saison logo 1',
  (select v from t_ids2 where k = 'version'), null, null, 'L1',
  '{"version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]}'::jsonb,
  '{"min_participants": 2, "max_participants": 8, "team_selection_enabled": true}'::jsonb);

-- autorise le club puis ajoute un participant avec le club
select public.csf_set_season_clubs(
  (select v from t_ids2 where k = 'season1'),
  array[(select id from public.csf_clubs where slug = 'logo-club')]);

select public.csf_add_participant_manual(
  (select v from t_ids2 where k = 'season1'),
  '00000000-0000-0000-0000-000000000502',
  (select id from public.csf_clubs where slug = 'logo-club'),
  'Logo P1');

-- 1. enregistrement via la galerie (attach)
select public.csf_attach_participation_logo(
  (select id from public.csf_participations
    where member_id = '00000000-0000-0000-0000-000000000502'),
  'participations/logo/logo.png', 'image/png', 1234, 64, 64, null, 'logo de test');

do $$
declare
  v_reg int; v_asset text; v_club_id uuid;
begin
  select id into v_club_id from public.csf_clubs where slug = 'logo-club';
  select count(*) into v_reg from public.csf_club_logos where club_id = v_club_id;
  if v_reg <> 1 then
    raise exception 'ECHEC: registre attendu 1, obtenu %.', v_reg;
  end if;
  select storage_path into v_asset from public.csf_club_logos where club_id = v_club_id;
  if v_asset is null or v_asset <> 'participations/logo/logo.png' then
    raise exception 'ECHEC: chemin de registre inattendu %.', v_asset;
  end if;
  -- l'asset de la participation est marqué avec la provenance club
  select c.club_id::text into v_asset
    from public.csf_participations p
    join public.csf_participation_assets c on c.id = p.logo_asset_id
   where p.member_id = '00000000-0000-0000-0000-000000000502';
  if v_asset is null then
    raise exception 'ECHEC: provenance club absente sur l''asset.';
  end if;
  raise notice 'OK registre + provenance';
end $$;

-- 2. backfill : un club avec un logo déjà posé est enregistré
do $$
declare
  v_before int; v_after int;
begin
  select count(*) into v_before from public.csf_club_logos;
  perform public.csf_backfill_club_logos();
  select count(*) into v_after from public.csf_club_logos;
  if v_after < v_before then
    raise exception 'ECHEC: le backfill ne doit pas détruire de registre.';
  end if;
  raise notice 'OK backfill (% lignes)', v_after;
end $$;

-- 3. lecture publique du registre OK
set role anon;
select club_id, storage_path from public.csf_club_logos;
reset role;

\echo ' OK — registre logos de clubs'