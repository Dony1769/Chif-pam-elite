-- CSFMMPH — Ballon d'Or : ouverture, vote pondéré, dépouillement, publication.
--
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_ballon_dor.sql

\set ON_ERROR_STOP on

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       'bd' || n || '@ballon.test'
from generate_series(1, 13) as n
on conflict (id) do nothing;

insert into public.csf_members (id, nickname, status)
select ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid,
       'BD' || lpad(n::text, 2, '0'), 'active'
from generate_series(1, 13) as n
on conflict (id) do nothing;

update public.csf_members
   set community_code = 'BD-' || right(id::text, 2)
 where id::text like '00000000-0000-0000-0000-0000000004%';

-- 11 = player électeur, 12 = ADM de championnat, 13 = ADM principal
insert into public.csf_admin_assignments (member_id, role)
values ('00000000-0000-0000-0000-000000000412', 'council')
on conflict do nothing;

insert into public.csf_admin_assignments (member_id, role)
values ('00000000-0000-0000-0000-000000000413', 'principal')
on conflict do nothing;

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

-- 2. Le principal ouvre avec dix nommés ----------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000413', false);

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
  null,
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
end $$;

-- 3. Un second vote est refusé tant que l'édition est en cours -----------------

do $$
begin
  begin
    perform public.csf_open_ballon_dor('Doublon', '[]'::jsonb, null, 7);
    raise exception 'ECHEC: deux éditions ouvertes en même temps';
  exception when check_violation then null;
  end;
end $$;

-- 4. Le player vote : poids 1,00 ------------------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000411', false);

select public.csf_cast_ballon_dor_ballot(
  (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1),
  (select array_agg(('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid order by n)
     from generate_series(1, 10) as n)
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

-- 5. Un nommé ne peut pas voter pour lui-même ----------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000401', false);
do $$
begin
  begin
    perform public.csf_cast_ballon_dor_ballot(
      (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1),
      (select array_agg(('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid order by n)
         from generate_series(1, 10) as n)
    );
    raise exception 'ECHEC: auto-vote accepté';
  exception when check_violation then null;
  end;
end $$;

-- 6. ADM de championnat (1,40) puis ADM principal (1,70) -----------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000412', false);
select public.csf_cast_ballon_dor_ballot(
  (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1),
  (select array_agg(('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid order by n)
     from generate_series(1, 10) as n)
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000413', false);
select public.csf_cast_ballon_dor_ballot(
  (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1),
  (select array_agg(('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid order by n)
     from generate_series(1, 10) as n)
);

-- 7. Le dépouillement additionne les poids -------------------------------------

do $$
declare
  v_top record;
begin
  select * into v_top from public.csf_ballon_dor_tally(
    (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1)
  ) limit 1;

  -- 10 points × (1,00 + 1,40 + 1,70)
  if v_top.member_id <> '00000000-0000-0000-0000-000000000401'::uuid then
    raise exception 'ECHEC: lauréat attendu BD01, obtenu %', v_top.nickname;
  end if;
  if v_top.points <> 41.00 then
    raise exception 'ECHEC: points attendus 41.00, obtenus %', v_top.points;
  end if;
  if v_top.player_points <> 10.00 or v_top.admin_points <> 14.00 or v_top.principal_points <> 17.00 then
    raise exception 'ECHEC: détail par électeur incorrect (%, %, %)',
      v_top.player_points, v_top.admin_points, v_top.principal_points;
  end if;
  if v_top.firsts <> 3 or v_top.ballots <> 3 then
    raise exception 'ECHEC: décompte des premiers votes incorrect (%/%)', v_top.firsts, v_top.ballots;
  end if;
end $$;

-- 8. Publication refusée tant que le vote est ouvert ---------------------------

do $$
begin
  begin
    perform public.csf_publish_ballon_dor(
      (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1));
    raise exception 'ECHEC: publication acceptée pendant le vote';
  exception when check_violation then null;
  end;
end $$;

-- 9. Clôture puis publication --------------------------------------------------

select public.csf_close_ballon_dor(
  (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1));

do $$
declare
  v_winner uuid;
begin
  v_winner := public.csf_publish_ballon_dor(
    (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1));

  if v_winner <> '00000000-0000-0000-0000-000000000401'::uuid then
    raise exception 'ECHEC: lauréat publié inattendu (%)', v_winner;
  end if;
  if (select status from public.csf_ballon_dor_editions order by edition_no desc limit 1) <> 'published' then
    raise exception 'ECHEC: édition non publiée';
  end if;
  if (select count(*) from public.csf_member_events
       where member_id = v_winner and event_type = 'ballon_dor') <> 1 then
    raise exception 'ECHEC: événement de carrière manquant';
  end if;
end $$;

-- 10. Le dépouillement est public une fois publié ------------------------------

set role anon;
do $$
declare
  v_count int;
begin
  select count(*) into v_count from public.csf_ballon_dor_tally(
    (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1));
  if v_count <> 10 then
    raise exception 'ECHEC: dépouillement public incomplet (%)', v_count;
  end if;
end $$;
reset role;

\echo ' OK — Ballon d’Or : ouverture, vote pondéré, dépouillement et publication'
