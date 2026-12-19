-- CSFMMPH — Ballon d'Or : top 3, deux tours, éligibilité et révélation.
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_ballon_dor_spotlight.sql
--
-- Tout se joue dans une transaction annulée : aucune édition ne reste en base.

begin;

-- 1. Six players engagés dans une ligue principale ; le sixième votera.
create temp table cand on commit drop as
select m.id, m.nickname, row_number() over (order by m.nickname) rn
from public.csf_members m
where exists (
  select 1 from public.csf_participations p
  join public.csf_seasons s on s.id = p.season_id
  join public.csf_championships c on c.id = s.championship_id
  where p.member_id = m.id and p.status = 'active'
    and c.category = 'main' and c.kind = 'league' and c.name not ilike '%barrage%'
)
order by m.nickname
limit 6;

create temp table who on commit drop as
select (select id from cand where rn = 6) as voter_id,
       (select member_id from public.csf_admin_assignments
         where role = 'principal' and revoked_at is null limit 1) as admin_id;

do $$
begin
  if (select count(*) from cand) < 6 then
    raise exception 'ECHEC: six players engagés sont nécessaires (trouvés %)', (select count(*) from cand);
  end if;
  if (select admin_id from who) is null then
    raise exception 'ECHEC: aucun ADM principal dans la base de test';
  end if;
end $$;

-- Les tables de travail sont créées par le rôle de test : elles doivent être
-- lisibles par `authenticated`, qui exécute les RPC.
grant select on cand, who to authenticated;

-- 2. Ouverture par l'ADM principal : cinq nommés figés.
set role authenticated;
select set_config('request.jwt.claim.sub', (select admin_id::text from who), false);

create temp table ed on commit drop as
select public.csf_open_ballon_dor(
  'Ballon d’Or — test',
  (select jsonb_agg(jsonb_build_object('memberId', id, 'rank', rn, 'rating', 6.5, 'matches', 2, 'coverage', 0.5)) from cand),
  null, 7) as id;

grant select on ed to authenticated;

-- 3. Un player engagé est éligible ; l'ADM du scrutin l'est aussi s'il a joué.
do $$
begin
  if not public.csf_ballon_dor_eligible((select voter_id from who), (select id from ed)) then
    raise exception 'ECHEC: un player engagé devrait être éligible';
  end if;
end $$;

-- 4. Le votant ne peut pas voter pour lui-même.
select set_config('request.jwt.claim.sub', (select voter_id::text from who), false);
do $$
begin
  begin
    perform public.csf_cast_ballon_dor_ballot((select id from ed), array[
      (select id from cand where rn = 6),
      (select id from cand where rn = 1),
      (select id from cand where rn = 2)]);
    raise exception 'ECHEC: le vote pour soi-même a été accepté';
  exception when check_violation then null;
  end;
end $$;

-- 5. Un bulletin de trois noms vaut 5 + 3 + 1 points.
do $$
declare
  v_points int;
begin
  perform public.csf_cast_ballon_dor_ballot((select id from ed), array[
    (select id from cand where rn = 1),
    (select id from cand where rn = 2),
    (select id from cand where rn = 3)]);

  select sum(case rank when 1 then 5 when 2 then 3 else 1 end) into v_points
    from public.csf_ballon_dor_votes
   where edition_id = (select id from ed) and phase = 'player';

  if v_points <> 9 then
    raise exception 'ECHEC: un top 3 complet doit valoir 9 points (reçu %)', v_points;
  end if;
end $$;

-- 6. La superposition ne repropose pas un bulletin déjà déposé. Elle est
--    réservée au serveur : le test l'appelle donc hors du rôle `authenticated`.
reset role;
do $$
begin
  if public.csf_ballon_dor_spotlight((select voter_id from who)) ->> 'kind' <> 'none' then
    raise exception 'ECHEC: la superposition revient après un vote';
  end if;
end $$;

-- 7. Clôture des players, clôture des ADM, publication.
set role authenticated;
select set_config('request.jwt.claim.sub', (select admin_id::text from who), false);
select public.csf_ballon_dor_close_players((select id from ed), 3);
select public.csf_ballon_dor_close_admins((select id from ed));

do $$
declare
  v_place int;
begin
  select place into v_place from public.csf_ballon_dor_ranking((select id from ed)) limit 1;
  if v_place is null then
    raise exception 'ECHEC: le classement est vide';
  end if;
end $$;

select public.csf_publish_ballon_dor((select id from ed));
reset role;

-- 8. La révélation apparaît une fois, puis ne revient plus.
do $$
declare
  v_kind text;
begin
  select public.csf_ballon_dor_spotlight((select member_id from public.csf_ballon_dor_candidates
                                          where edition_id = (select id from ed) limit 1)) ->> 'kind'
    into v_kind;
  if v_kind <> 'reveal' then
    raise exception 'ECHEC: la révélation n’est pas proposée après publication (reçu %)', v_kind;
  end if;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub',
  (select member_id::text from public.csf_ballon_dor_candidates where edition_id = (select id from ed) limit 1),
  false);
select public.csf_ballon_dor_mark_reveal((select id from ed));
reset role;

do $$
begin
  if public.csf_ballon_dor_spotlight((select member_id from public.csf_ballon_dor_candidates
                                       where edition_id = (select id from ed) limit 1)) ->> 'kind' <> 'none' then
    raise exception 'ECHEC: la révélation revient après avoir été vue';
  end if;
end $$;

select ' OK — Ballon d''Or : top 3, deux tours, révélation' as result;

rollback;
