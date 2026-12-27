-- CSFMMPH — distinctions d'édition : Soulier d'Or et meilleure défense CSFMMPH.
--
-- Deux championnats de la même édition, un joueur engagé dans les deux : ses
-- buts et ses buts encaissés s'additionnent. Le test vérifie aussi l'idempotence
-- de la cérémonie, le volet d'un nommé et la superposition vue une seule fois.
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_edition_honours.sql

\set ON_ERROR_STOP on

begin;

-- Les déclencheurs d'inscription ChifPam créent un profil par compte ; ils ne
-- concernent pas ce test et leur contrainte téléphone est globale.
set local session_replication_role = replica;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000801', 'head@edition.test'),
  ('00000000-0000-0000-0000-000000000802', 'm1@edition.test'),
  ('00000000-0000-0000-0000-000000000803', 'm2@edition.test'),
  ('00000000-0000-0000-0000-000000000804', 'm3@edition.test')
on conflict (id) do nothing;

set local session_replication_role = origin;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000801', 'EDITION_HEAD'),
  ('00000000-0000-0000-0000-000000000802', 'EDITION_M1'),
  ('00000000-0000-0000-0000-000000000803', 'EDITION_M2'),
  ('00000000-0000-0000-0000-000000000804', 'EDITION_M3')
on conflict (id) do nothing;

update public.csf_members set community_code = 'EDI-' || right(id::text, 3)
 where id in (
   '00000000-0000-0000-0000-000000000801',
   '00000000-0000-0000-0000-000000000802',
   '00000000-0000-0000-0000-000000000803',
   '00000000-0000-0000-0000-000000000804');

insert into public.csf_championships (id, slug, name, short_name) values
  ('00000000-0000-0000-0000-0000000008a1', 'edition-league', 'Edition League', 'EL'),
  ('00000000-0000-0000-0000-0000000008a2', 'edition-cup', 'Edition Cup', 'EC'),
  ('00000000-0000-0000-0000-0000000008a3', 'edition-empty', 'Edition Empty', 'EE')
on conflict (id) do nothing;

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000801', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000801'
    and role = 'principal' and revoked_at is null
);

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000801';

create temporary table t_edition (k text primary key, v uuid);

insert into t_edition
select 'format', public.csf_create_format('Edition Format', 'league_double', '{
  "version": 2,
  "kind": "league_double",
  "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
  "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
  "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
}'::jsonb, 'Format des distinctions d''édition');

insert into t_edition
select 'version', fv.id from public.csf_format_versions fv
 where fv.format_id = (select v from t_edition where k = 'format')
 order by fv.version desc limit 1;

-- Saison A (ligue) : M1 marque 4 buts, n'en encaisse aucun.
insert into t_edition
select 'seasonA', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000008a1', 'Édition ligue',
  (select v from t_edition where k = 'version'), null, null, 'E-TEST-2027',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

select public.csf_open_season_registration((select v from t_edition where k = 'seasonA'));

insert into t_edition select 'a1', public.csf_add_participant_manual(
  (select v from t_edition where k = 'seasonA'), '00000000-0000-0000-0000-000000000802', null, null);
insert into t_edition select 'a2', public.csf_add_participant_manual(
  (select v from t_edition where k = 'seasonA'), '00000000-0000-0000-0000-000000000803', null, null);

select public.csf_replace_fixtures((select v from t_edition where k = 'seasonA'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_edition where k = 'a1'),
                     'away_participation_id', (select v from t_edition where k = 'a2'), 'matchday', 1),
  jsonb_build_object('home_participation_id', (select v from t_edition where k = 'a2'),
                     'away_participation_id', (select v from t_edition where k = 'a1'), 'matchday', 2)
));

insert into t_edition select 'am1', m.id from public.csf_matches m
 where m.season_id = (select v from t_edition where k = 'seasonA')
   and m.home_participation_id = (select v from t_edition where k = 'a1');
insert into t_edition select 'am2', m.id from public.csf_matches m
 where m.season_id = (select v from t_edition where k = 'seasonA')
   and m.home_participation_id = (select v from t_edition where k = 'a2');

select public.csf_submit_result_v2((select v from t_edition where k = 'am1'), 3, 0, null, null, null);
select public.csf_validate_result_v2((select v from t_edition where k = 'am1'));
select public.csf_submit_result_v2((select v from t_edition where k = 'am2'), 0, 1, null, null, null);
select public.csf_validate_result_v2((select v from t_edition where k = 'am2'));

-- Saison B (coupe) : M1 ajoute 2 buts et encaisse 1.
insert into t_edition
select 'seasonB', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000008a2', 'Édition coupe',
  (select v from t_edition where k = 'version'), null, null, 'E-TEST-2027',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

select public.csf_open_season_registration((select v from t_edition where k = 'seasonB'));

insert into t_edition select 'b1', public.csf_add_participant_manual(
  (select v from t_edition where k = 'seasonB'), '00000000-0000-0000-0000-000000000802', null, null);
insert into t_edition select 'b2', public.csf_add_participant_manual(
  (select v from t_edition where k = 'seasonB'), '00000000-0000-0000-0000-000000000804', null, null);

select public.csf_replace_fixtures((select v from t_edition where k = 'seasonB'), jsonb_build_array(
  jsonb_build_object('home_participation_id', (select v from t_edition where k = 'b1'),
                     'away_participation_id', (select v from t_edition where k = 'b2'), 'matchday', 1),
  jsonb_build_object('home_participation_id', (select v from t_edition where k = 'b2'),
                     'away_participation_id', (select v from t_edition where k = 'b1'), 'matchday', 2)
));

insert into t_edition select 'bm1', m.id from public.csf_matches m
 where m.season_id = (select v from t_edition where k = 'seasonB')
   and m.home_participation_id = (select v from t_edition where k = 'b1');
insert into t_edition select 'bm2', m.id from public.csf_matches m
 where m.season_id = (select v from t_edition where k = 'seasonB')
   and m.home_participation_id = (select v from t_edition where k = 'b2');

select public.csf_submit_result_v2((select v from t_edition where k = 'bm1'), 2, 1, null, null, null);
select public.csf_validate_result_v2((select v from t_edition where k = 'bm1'));
select public.csf_submit_result_v2((select v from t_edition where k = 'bm2'), 0, 0, null, null, null);
select public.csf_validate_result_v2((select v from t_edition where k = 'bm2'));

-- Une compétition principale vide (comme un barrage sans participant) ne doit
-- pas empêcher la cérémonie.
insert into t_edition
select 'seasonEmpty', public.csf_create_season_v2(
  '00000000-0000-0000-0000-0000000008a3', 'Édition vide',
  (select v from t_edition where k = 'version'), null, null, 'E-TEST-2027',
  '{
    "version": 2, "kind": "league_double", "cycle_kind": "league_double",
    "points_win": 3, "points_draw": 1, "points_loss": 0, "forfeit_score": 3,
    "tiebreakers": ["points", "goal_diff", "goals_for", "wins"],
    "phases": [{"code": "league", "name": "Championnat", "type": "league", "double_round": true}]
  }'::jsonb,
  '{"min_participants": 2, "max_participants": 2}'::jsonb);

-- 1. La cérémonie agrège les deux championnats qui ont joué ------------------

select public.csf_award_edition_honours('E-TEST-2027');

do $$
declare
  v_golden jsonb;
  v_defence jsonb;
  v_rows int;
begin
  select count(*)::int into v_rows
    from public.csf_edition_awards a
    join public.csf_trophies t on t.id = a.trophy_id
   where a.edition_no = 'E-TEST-2027'
     and t.code in ('golden_boot', 'best_defence_global');
  if v_rows <> 2 then
    raise exception 'ECHEC: deux distinctions attendues, % trouvée(s)', v_rows;
  end if;

  select to_jsonb(a) into v_golden
    from public.csf_edition_awards a
    join public.csf_trophies t on t.id = a.trophy_id
   where a.edition_no = 'E-TEST-2027' and t.code = 'golden_boot';
  if v_golden is null or (v_golden ->> 'member_id')::uuid <> '00000000-0000-0000-0000-000000000802'::uuid then
    raise exception 'ECHEC: Soulier d''Or attribué à %', v_golden;
  end if;
  if (v_golden ->> 'value')::int <> 6
     or (v_golden -> 'details' ->> 'matches')::int <> 4
     or (v_golden -> 'details' ->> 'competitions')::int <> 2 then
    raise exception 'ECHEC: Soulier d''Or incohérent (%)', v_golden;
  end if;

  select to_jsonb(a) into v_defence
    from public.csf_edition_awards a
    join public.csf_trophies t on t.id = a.trophy_id
   where a.edition_no = 'E-TEST-2027' and t.code = 'best_defence_global';
  if v_defence is null or (v_defence ->> 'member_id')::uuid <> '00000000-0000-0000-0000-000000000802'::uuid then
    raise exception 'ECHEC: meilleure défense attribuée à %', v_defence;
  end if;
  if (v_defence ->> 'value')::int <> 1
     or (v_defence -> 'details' ->> 'matches')::int <> 4
     or (v_defence -> 'details' ->> 'perMatch')::numeric <> 0.25 then
    raise exception 'ECHEC: meilleure défense incohérente (%)', v_defence;
  end if;

  if not exists (
    select 1 from public.csf_edition_award_ceremonies c where c.edition_no = 'E-TEST-2027'
  ) then
    raise exception 'ECHEC: la cérémonie n''est pas publiée';
  end if;
end $$;

-- 2. Idempotence : une seconde cérémonie ne duplique rien --------------------

select public.csf_award_edition_honours('E-TEST-2027');

do $$
declare
  v_rows int;
begin
  select count(*)::int into v_rows
    from public.csf_edition_awards a
    join public.csf_trophies t on t.id = a.trophy_id
   where a.edition_no = 'E-TEST-2027'
     and t.code in ('golden_boot', 'best_defence_global');
  if v_rows <> 2 then
    raise exception 'ECHEC: la cérémonie a dupliqué les distinctions (% lignes)', v_rows;
  end if;
end $$;

-- 3. Volet d'un nommé : compteurs et pièces -------------------------------

-- Un titre antérieur au site ne doit jamais gonfler le palmarès de la saison.
insert into public.csf_legacy_honours (member_id, championship_id, trophy_id, titles_count)
select '00000000-0000-0000-0000-000000000803',
       '00000000-0000-0000-0000-0000000008a1',
       t.id,
       3
  from public.csf_trophies t
 where t.code = 'champion'
on conflict (member_id, championship_id, trophy_id) do update
  set titles_count = excluded.titles_count;

do $$
declare
  v_payload jsonb;
  v_m1 jsonb;
  v_m2 jsonb;
begin
  v_payload := public.csf_member_honours(
    array['00000000-0000-0000-0000-000000000802'::uuid,
          '00000000-0000-0000-0000-000000000803'::uuid],
    'E-TEST-2027');

  select item into v_m1 from jsonb_array_elements(v_payload) item
   where item ->> 'memberId' = '00000000-0000-0000-0000-000000000802';
  select item into v_m2 from jsonb_array_elements(v_payload) item
   where item ->> 'memberId' = '00000000-0000-0000-0000-000000000803';

  if (v_m1 ->> 'goldenBoots')::int <> 1
     or (v_m1 ->> 'bestDefences')::int <> 1
     or jsonb_array_length(v_m1 -> 'items') <> 2 then
    raise exception 'ECHEC: palmarès de M1 incohérent (%)', v_m1;
  end if;
  if (v_m2 ->> 'goldenBoots')::int <> 0
     or (v_m2 ->> 'bestDefences')::int <> 0
     or (v_m2 ->> 'careerTitles')::int <> 0
     or (v_m2 ->> 'legacyTitles')::int <> 3
     or (v_m2 ->> 'legacyHonours')::int <> 3
     or jsonb_array_length(v_m2 -> 'items') <> 0 then
    raise exception 'ECHEC: palmarès de M2 incohérent (%)', v_m2;
  end if;
end $$;

-- 4. Superposition : le lauréat la voit, la marque vue, elle disparaît ------

do $$
declare
  v_state jsonb;
begin
  v_state := public.csf_edition_awards_spotlight('00000000-0000-0000-0000-000000000802');
  if v_state ->> 'kind' <> 'awards'
     or jsonb_array_length(v_state -> 'awards') <> 2
     or (v_state ->> 'honours')::int <> 2 then
    raise exception 'ECHEC: superposition du lauréat incohérente (%)', v_state;
  end if;

  if public.csf_edition_awards_spotlight('00000000-0000-0000-0000-000000000803') ->> 'kind' <> 'none' then
    raise exception 'ECHEC: un joueur sans distinction ne doit rien voir';
  end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000802';
select public.csf_edition_awards_mark_seen('E-TEST-2027');
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000801';

do $$
begin
  if public.csf_edition_awards_spotlight('00000000-0000-0000-0000-000000000802') ->> 'kind' <> 'none' then
    raise exception 'ECHEC: la cérémonie doit disparaître une fois vue';
  end if;
end $$;

\echo ' OK — distinctions d’édition : Soulier d’Or, meilleure défense CSFMMPH'

rollback;
