-- CSFMMPH — Ballon d'Or : ouverture, vote à deux tours, dépouillement, publication.
--
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_ballon_dor.sql
--
-- Le scrutin se joue en deux tours : les players classent leurs trois favoris
-- (5, 3 puis 1 point), puis les ADM votent avec un poids de rôle. Un player ne
-- vote que s'il est engagé dans un championnat principal de l'édition ancrée.
-- Tout est annulé à la fin pour ne pas polluer les tests suivants.

\set ON_ERROR_STOP on

begin;

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       'bd' || n || '@ballon.test'
from generate_series(1, 14) as n
on conflict (id) do nothing;

insert into public.csf_members (id, nickname, status)
select ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       'BD' || lpad(n::text, 2, '0'), 'active'
from generate_series(1, 14) as n
on conflict (id) do nothing;

update public.csf_members
   set community_code = 'BD-' || right(id::text, 2)
 where id::text like '00000000-0000-0000-0000-0000000004%';

-- 401..410 nommés, 411 player électeur, 412 conseiller, 413 principal,
-- 414 membre sans championnat (non éligible au vote des players).
insert into public.csf_admin_assignments (member_id, role)
values ('00000000-0000-0000-0000-000000000412', 'council')
on conflict do nothing;

insert into public.csf_admin_assignments (member_id, role)
values ('00000000-0000-0000-0000-000000000413', 'principal')
on conflict do nothing;

-- Un championnat principal donne l'éligibilité au vote des players.
insert into public.csf_championships (id, slug, name, short_name, kind, category)
values ('00000000-0000-0000-0000-00000000bd01', 'ballon-test-league', 'Ballon Test League', 'BTL', 'league', 'main')
on conflict (id) do nothing;

insert into public.csf_seasons (id, championship_id, label, edition_no, status)
values ('00000000-0000-0000-0000-00000000bd02', '00000000-0000-0000-0000-00000000bd01',
        'Ballon Test S1', 'S1', 'running')
on conflict (id) do nothing;

insert into public.csf_participations (season_id, member_id, status)
select '00000000-0000-0000-0000-00000000bd02',
       ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       'active'
from generate_series(1, 11) as n
on conflict (season_id, member_id) do nothing;

-- 1. Ouverture réservée au principal -------------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000411', false);
do $$
begin
  begin
    perform public.csf_open_ballon_dor('Ballon d''Or test', '[]'::jsonb, null, 7);
    raise exception 'ECHEC: un player a pu ouvrir une édition';
  exception when insufficient_privilege then null;
  end;
end $$;

\echo ' OK — ouverture réservée aux ADM principaux'

-- 2. Moins de trois nommés est refusé ------------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000413', false);
do $$
begin
  begin
    perform public.csf_open_ballon_dor('Trop court', (
      select jsonb_agg(jsonb_build_object(
        'memberId', ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
        'rank', n, 'rating', 9.0, 'matches', 10, 'coverage', 0.5))
      from generate_series(1, 2) as n), null, 7);
    raise exception 'ECHEC: deux nommés ont suffi';
  exception when check_violation then null;
  end;
end $$;

-- 3. Le principal ouvre avec dix nommés ----------------------------------------

select public.csf_open_ballon_dor(
  'Ballon d''Or 2026',
  (
    select jsonb_agg(jsonb_build_object(
      'memberId', ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
      'rank', n,
      'rating', 9.5 - n * 0.1,
      'matches', 12,
      'coverage', 0.5
    ))
    from generate_series(1, 10) as n
  ),
  '00000000-0000-0000-0000-00000000bd02',
  7
);

select set_config('csf.test_edition',
  (select id::text from public.csf_ballon_dor_editions order by edition_no desc limit 1), false);

do $$
begin
  if (select count(*) from public.csf_ballon_dor_candidates
       where edition_id = current_setting('csf.test_edition')::uuid) <> 10 then
    raise exception 'ECHEC: dix nommés attendus';
  end if;
  if (select status from public.csf_ballon_dor_editions
       where id = current_setting('csf.test_edition')::uuid) <> 'voting' then
    raise exception 'ECHEC: le vote des players doit être ouvert';
  end if;
end $$;

\echo ' OK — dix nommés, vote des players ouvert'

-- 4. Un membre sans championnat principal ne vote pas --------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000414', false);
do $$
begin
  begin
    perform public.csf_cast_ballon_dor_ballot(
      current_setting('csf.test_edition')::uuid,
      array['00000000-0000-0000-0000-000000000401'::uuid,
            '00000000-0000-0000-0000-000000000402'::uuid,
            '00000000-0000-0000-0000-000000000403'::uuid]);
    raise exception 'ECHEC: un membre non engagé a voté';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 5. Le player vote : poids 1,00 ------------------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000411', false);
select public.csf_cast_ballon_dor_ballot(
  current_setting('csf.test_edition')::uuid,
  array['00000000-0000-0000-0000-000000000401'::uuid,
        '00000000-0000-0000-0000-000000000402'::uuid,
        '00000000-0000-0000-0000-000000000403'::uuid]
);

do $$
declare
  v_weight numeric;
begin
  select distinct weight into v_weight from public.csf_ballon_dor_votes
   where voter_member_id = '00000000-0000-0000-0000-000000000411';
  if v_weight <> 1.00 then
    raise exception 'ECHEC: poids du player attendu 1.00, obtenu %', v_weight;
  end if;
end $$;

\echo ' OK — bulletin du player au poids 1,00'

-- 6. Trois favoris exactement, et jamais soi-même ------------------------------

do $$
begin
  begin
    perform public.csf_cast_ballon_dor_ballot(
      current_setting('csf.test_edition')::uuid,
      array['00000000-0000-0000-0000-000000000401'::uuid,
            '00000000-0000-0000-0000-000000000402'::uuid]);
    raise exception 'ECHEC: un bulletin de deux noms est accepté';
  exception when check_violation then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000401', false);
do $$
begin
  begin
    perform public.csf_cast_ballon_dor_ballot(
      current_setting('csf.test_edition')::uuid,
      array['00000000-0000-0000-0000-000000000401'::uuid,
            '00000000-0000-0000-0000-000000000402'::uuid,
            '00000000-0000-0000-0000-000000000403'::uuid]);
    raise exception 'ECHEC: auto-vote accepté';
  exception when check_violation then null;
  end;
end $$;

\echo ' OK — trois favoris exigés, auto-vote refusé'

-- 7. Clôture du tour des players ----------------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000413', false);
select public.csf_ballon_dor_close_players(current_setting('csf.test_edition')::uuid, 3);

do $$
begin
  if (select status from public.csf_ballon_dor_editions
       where id = current_setting('csf.test_edition')::uuid) <> 'admin_voting' then
    raise exception 'ECHEC: le tour des ADM n''est pas ouvert';
  end if;
end $$;

-- Un player ne vote plus au tour des ADM.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000411', false);
do $$
begin
  begin
    perform public.csf_cast_ballon_dor_ballot(
      current_setting('csf.test_edition')::uuid,
      array['00000000-0000-0000-0000-000000000401'::uuid,
            '00000000-0000-0000-0000-000000000402'::uuid,
            '00000000-0000-0000-0000-000000000403'::uuid]);
    raise exception 'ECHEC: un player a voté au tour des ADM';
  exception when insufficient_privilege then null;
  end;
end $$;

\echo ' OK — clôture du tour des players'

-- 8. ADM de conseil (1,40) puis ADM principal (1,70) ---------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000412', false);
select public.csf_cast_ballon_dor_ballot(
  current_setting('csf.test_edition')::uuid,
  array['00000000-0000-0000-0000-000000000401'::uuid,
        '00000000-0000-0000-0000-000000000402'::uuid,
        '00000000-0000-0000-0000-000000000403'::uuid]
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000413', false);
select public.csf_cast_ballon_dor_ballot(
  current_setting('csf.test_edition')::uuid,
  array['00000000-0000-0000-0000-000000000401'::uuid,
        '00000000-0000-0000-0000-000000000402'::uuid,
        '00000000-0000-0000-0000-000000000403'::uuid]
);

-- 9. Le dépouillement additionne les poids -------------------------------------

do $$
declare
  v_top record;
begin
  select * into v_top from public.csf_ballon_dor_tally(
    current_setting('csf.test_edition')::uuid
  ) limit 1;

  -- 5 points × (1,00 + 1,40 + 1,70)
  if v_top.member_id <> '00000000-0000-0000-0000-000000000401'::uuid then
    raise exception 'ECHEC: lauréat attendu BD01, obtenu %', v_top.nickname;
  end if;
  if v_top.points <> 20.50 then
    raise exception 'ECHEC: points attendus 20.50, obtenus %', v_top.points;
  end if;
  if v_top.player_points <> 5.00 or v_top.admin_points <> 7.00 or v_top.principal_points <> 8.50 then
    raise exception 'ECHEC: détail par électeur incorrect (%, %, %)',
      v_top.player_points, v_top.admin_points, v_top.principal_points;
  end if;
  if v_top.firsts <> 3 or v_top.ballots <> 3 then
    raise exception 'ECHEC: décompte des premiers votes incorrect (%/%)', v_top.firsts, v_top.ballots;
  end if;
end $$;

\echo ' OK — dépouillement pondéré par rôle'

-- 10. Publication refusée tant qu'un tour est ouvert ---------------------------

do $$
begin
  begin
    perform public.csf_publish_ballon_dor(current_setting('csf.test_edition')::uuid);
    raise exception 'ECHEC: publication acceptée pendant le vote des ADM';
  exception when check_violation then null;
  end;
end $$;

-- 11. Clôture puis publication -------------------------------------------------

select public.csf_ballon_dor_close_admins(current_setting('csf.test_edition')::uuid);

do $$
declare
  v_winner uuid;
begin
  v_winner := public.csf_publish_ballon_dor(current_setting('csf.test_edition')::uuid);

  if v_winner <> '00000000-0000-0000-0000-000000000401'::uuid then
    raise exception 'ECHEC: lauréat publié inattendu (%)', v_winner;
  end if;
  if (select status from public.csf_ballon_dor_editions
       where id = current_setting('csf.test_edition')::uuid) <> 'published' then
    raise exception 'ECHEC: édition non publiée';
  end if;
  if (select count(*) from public.csf_member_events
       where member_id = v_winner and event_type = 'ballon_dor') <> 1 then
    raise exception 'ECHEC: événement de carrière manquant';
  end if;
  if not exists (
    select 1 from public.csf_trophy_awards ta
    join public.csf_trophies t on t.id = ta.trophy_id
    where ta.member_id = v_winner and t.code = 'ballon_dor'
  ) then
    raise exception 'ECHEC: trophée du lauréat manquant';
  end if;
end $$;

\echo ' OK — clôture, publication et trophée du lauréat'

-- 12. Dépouillement et classement publics après publication --------------------

set role anon;
do $$
declare
  v_count int;
  v_top record;
begin
  -- Seuls les nommés qui ont reçu des points figurent au dépouillement.
  select count(*) into v_count from public.csf_ballon_dor_tally(current_setting('csf.test_edition')::uuid);
  if v_count <> 3 then
    raise exception 'ECHEC: dépouillement public inattendu (%)', v_count;
  end if;

  select * into v_top from public.csf_ballon_dor_ranking(current_setting('csf.test_edition')::uuid)
   order by place limit 1;
  -- 35 % vote (100) + 25 % note (9,4 → 100) + 30 % performance (0, sans relevé)
  if v_top.score <> 60.00 then
    raise exception 'ECHEC: score du lauréat attendu 60.00, obtenu %', v_top.score;
  end if;

  select * into v_top from public.csf_ballon_dor_ranking(current_setting('csf.test_edition')::uuid)
   order by place offset 1 limit 1;
  -- 12,30 / 20,50 des voix → 60 de vote normalisé, note 100, performance 0
  if v_top.score <> 46.00 then
    raise exception 'ECHEC: score du deuxième attendu 46.00, obtenu %', v_top.score;
  end if;
end $$;
reset role;

\echo ' OK — Ballon d’Or : ouverture, vote à deux tours, dépouillement et publication'

rollback;
