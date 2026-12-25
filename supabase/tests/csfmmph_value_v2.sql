-- CSFMMPH — modèle de valeur v2 : éligibilité archivée, performance, palmarès,
-- publication manuelle et Hall of Fame.
--
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_value_v2.sql
-- Tout est annulé à la fin.

\set ON_ERROR_STOP on

begin;

-- Membres : 451..454 nommés, 450 principal.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       'v2-' || n || '@ballon.test'
from generate_series(50, 56) as n
on conflict (id) do nothing;

insert into public.csf_members (id, nickname, status)
select ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       'V2-' || lpad(n::text, 2, '0'), 'active'
from generate_series(50, 56) as n
on conflict (id) do nothing;

update public.csf_members
   set community_code = 'V2-' || right(id::text, 2)
 where id::text like '00000000-0000-0000-0000-00000000045%';

insert into public.csf_admin_assignments (member_id, role)
values ('00000000-0000-0000-0000-000000000450', 'principal')
on conflict do nothing;

insert into public.csf_championships (id, slug, name, short_name, kind, category)
values ('00000000-0000-0000-0000-00000000d201', 'v2-test-league', 'V2 Test League', 'V2', 'league', 'main')
on conflict (id) do nothing;

insert into public.csf_seasons (id, championship_id, label, edition_no, status)
values ('00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d201',
        'V2 Test S1', 'V2', 'archived')
on conflict (id) do nothing;

insert into public.csf_participations (id, season_id, member_id, status)
values
  ('00000000-0000-0000-0000-00000000d211', '00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-000000000451', 'active'),
  ('00000000-0000-0000-0000-00000000d212', '00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-000000000452', 'active'),
  ('00000000-0000-0000-0000-00000000d213', '00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-000000000453', 'active'),
  ('00000000-0000-0000-0000-00000000d214', '00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-000000000454', 'active')
on conflict (id) do nothing;

-- Bilan connu : 24 pts, 20 buts pour, 8 contre en 10 matchs → performance 69,9.
insert into public.csf_season_stats
  (season_id, participation_id, position, played, wins, draws, losses, goals_for, goals_against, goal_diff, points)
values
  ('00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d211', 1, 10, 8, 0, 2, 20, 8, 12, 24),
  ('00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d212', 2, 10, 5, 0, 5, 10, 15, -5, 15),
  ('00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d213', 3, 10, 0, 0, 10, 5, 30, -25, 0),
  ('00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d214', 4, 10, 0, 0, 10, 2, 40, -38, 0)
on conflict (season_id, participation_id) do nothing;

insert into public.csf_ballon_dor_editions
  (id, edition_no, label, status, anchor_season_id, opens_at, closes_at)
values
  ('00000000-0000-0000-0000-00000000d220', 999, 'V2 Test Ballon d''Or', 'closed',
   '00000000-0000-0000-0000-00000000d202', now() - interval '1 day', now() + interval '1 day')
on conflict (edition_no) do nothing;

insert into public.csf_ballon_dor_candidates
  (edition_id, member_id, seed_rank, seed_rating, seed_matches, seed_coverage)
values
  ('00000000-0000-0000-0000-00000000d220', '00000000-0000-0000-0000-000000000451', 1, 9.0, 10, 0.5),
  ('00000000-0000-0000-0000-00000000d220', '00000000-0000-0000-0000-000000000452', 2, 8.0, 10, 0.5),
  ('00000000-0000-0000-0000-00000000d220', '00000000-0000-0000-0000-000000000453', 3, 7.0, 10, 0.5),
  ('00000000-0000-0000-0000-00000000d220', '00000000-0000-0000-0000-000000000454', 4, 6.0, 10, 0.5)
on conflict (edition_id, member_id) do nothing;

insert into public.csf_ballon_dor_votes
  (edition_id, phase, voter_member_id, candidate_member_id, rank, weight)
values
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000455', '00000000-0000-0000-0000-000000000451', 1, 1.00),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000455', '00000000-0000-0000-0000-000000000452', 2, 1.00),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000455', '00000000-0000-0000-0000-000000000453', 3, 1.00),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000456', '00000000-0000-0000-0000-000000000451', 1, 1.40),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000456', '00000000-0000-0000-0000-000000000452', 2, 1.40),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000456', '00000000-0000-0000-0000-000000000453', 3, 1.40),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000450', '00000000-0000-0000-0000-000000000451', 1, 1.70),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000450', '00000000-0000-0000-0000-000000000452', 2, 1.70),
  ('00000000-0000-0000-0000-00000000d220', 'player', '00000000-0000-0000-0000-000000000450', '00000000-0000-0000-0000-000000000453', 3, 1.70)
on conflict (edition_id, phase, voter_member_id, candidate_member_id) do nothing;

-- Soulier d'Or de l'édition → palmarès 30.
insert into public.csf_edition_awards (edition_no, trophy_id, member_id, value, details)
select 'V2', t.id, '00000000-0000-0000-0000-000000000451', 20,
       jsonb_build_object('goals', 20, 'matches', 10, 'competitions', 1)
  from public.csf_trophies t
 where t.code = 'golden_boot'
on conflict (edition_no, trophy_id, member_id) do nothing;

-- 1. Une édition ancrée sur une saison archivée reste éligible ----------------
do $$
begin
  if not public.csf_ballon_dor_eligible(
    '00000000-0000-0000-0000-000000000451',
    '00000000-0000-0000-0000-00000000d220'
  ) then
    raise exception 'ECHEC: un player d''une saison archivée ne peut pas voter';
  end if;
end $$;

\echo ' OK — éligibilité d’une édition archivée'

-- 2. Performance, palmarès et score ------------------------------------------
do $$
declare
  v_top record;
  v_second record;
begin
  select * into v_top from public.csf_ballon_dor_ranking('00000000-0000-0000-0000-00000000d220')
   order by place limit 1;
  if v_top.member_id <> '00000000-0000-0000-0000-000000000451' then
    raise exception 'ECHEC: lauréat attendu 451, obtenu %', v_top.nickname;
  end if;
  if v_top.performance <> 69.9 then
    raise exception 'ECHEC: performance attendue 69.9, obtenue %', v_top.performance;
  end if;
  if v_top.honours <> 30.0 then
    raise exception 'ECHEC: palmarès attendu 30.0, obtenu %', v_top.honours;
  end if;
  if v_top.score <> 83.97 then
    raise exception 'ECHEC: score attendu 83.97, obtenu %', v_top.score;
  end if;

  select * into v_second from public.csf_ballon_dor_ranking('00000000-0000-0000-0000-00000000d220')
   order by place offset 1 limit 1;
  if v_second.performance <> 50.9 then
    raise exception 'ECHEC: performance du deuxième attendue 50.9, obtenue %', v_second.performance;
  end if;
  if v_second.score <> 61.27 then
    raise exception 'ECHEC: score du deuxième attendu 61.27, obtenu %', v_second.score;
  end if;
end $$;

\echo ' OK — performance 45/30/25 et palmarès 10 %'

-- 3. Publication manuelle : refus hors `closed`, Hall of Fame à la publication -
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000450', false);

update public.csf_ballon_dor_editions
   set status = 'draft'
 where id = '00000000-0000-0000-0000-00000000d220';

do $$
begin
  begin
    perform public.csf_publish_ballon_dor('00000000-0000-0000-0000-00000000d220');
    raise exception 'ECHEC: une édition draft a été publiée';
  exception when check_violation then null;
  end;
end $$;

update public.csf_ballon_dor_editions
   set status = 'closed'
 where id = '00000000-0000-0000-0000-00000000d220';

do $$
declare
  v_winner uuid;
begin
  v_winner := public.csf_publish_ballon_dor('00000000-0000-0000-0000-00000000d220');
  if v_winner <> '00000000-0000-0000-0000-000000000451' then
    raise exception 'ECHEC: lauréat publié inattendu (%)', v_winner;
  end if;
  if not exists (
    select 1 from public.csf_hall_of_fame
     where member_id = v_winner and category = 'ballon_dor'
  ) then
    raise exception 'ECHEC: lauréat absent du Hall of Fame';
  end if;
end $$;

\echo ' OK — publication manuelle et Hall of Fame'

rollback;
