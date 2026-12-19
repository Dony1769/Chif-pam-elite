-- CSFMMPH — Ballon d'Or : vingt nommés, top 3, deux tours, révélation --------
--
-- Le scrutin change de forme. Le système propose les vingt meilleures notes de
-- la saison (cinq championnats principaux + Ligue des Champions). Chaque player
-- éligible classe **ses trois** favoris : 5, 3 puis 1 point. Les ADM votent
-- ensuite, au même format, avec leur poids de rôle.
--
-- Seuls les players qui ont réellement pris part à un championnat principal de
-- l'édition (barrage exclu) reçoivent l'annonce et peuvent voter. Le vote reste
-- facultatif : s'abstenir est un choix explicite, enregistré, qui ne revient
-- plus.
--
-- Le lauréat ne sort pas du seul vote : `csf_ballon_dor_ranking` combine
--   · 50 % le vote (players + ADM, pondéré),
--   · 30 % la note moyenne de la saison,
--   · 20 % la performance collective (points/match, différence de buts/match,
--     titres remportés dans l'édition).
--
-- `csf_ballon_dor_spotlight` décide ce que voit un membre connecté : le bulletin
-- à remplir, celui des ADM, ou la révélation animée du top 5.

begin;

-- 1. Statuts et fenêtres -----------------------------------------------------

alter table public.csf_ballon_dor_editions
  drop constraint if exists csf_ballon_dor_editions_status_check;
alter table public.csf_ballon_dor_editions
  add constraint csf_ballon_dor_editions_status_check
  check (status in ('draft', 'voting', 'admin_voting', 'closed', 'published', 'cancelled'));

alter table public.csf_ballon_dor_editions
  add column if not exists admin_opens_at timestamptz,
  add column if not exists admin_closes_at timestamptz;

comment on column public.csf_ballon_dor_editions.admin_opens_at is
  'Ouverture du tour des ADM : à la clôture du vote des players.';

-- 2. Vingt nommés ------------------------------------------------------------

alter table public.csf_ballon_dor_candidates
  drop constraint if exists csf_ballon_dor_candidates_seed_rank_check;
alter table public.csf_ballon_dor_candidates
  add constraint csf_ballon_dor_candidates_seed_rank_check
  check (seed_rank between 1 and 20);

-- 3. Bulletins : trois choix, un tour par phase ------------------------------

alter table public.csf_ballon_dor_votes
  add column if not exists phase text not null default 'player';

alter table public.csf_ballon_dor_votes
  drop constraint if exists csf_ballon_dor_votes_phase_check;
alter table public.csf_ballon_dor_votes
  add constraint csf_ballon_dor_votes_phase_check check (phase in ('player', 'admin'));

alter table public.csf_ballon_dor_votes
  drop constraint if exists csf_ballon_dor_votes_rank_check;
alter table public.csf_ballon_dor_votes
  add constraint csf_ballon_dor_votes_rank_check check (rank between 1 and 3);

alter table public.csf_ballon_dor_votes
  drop constraint if exists csf_ballon_dor_votes_pkey;
alter table public.csf_ballon_dor_votes
  add primary key (edition_id, phase, voter_member_id, candidate_member_id);

alter table public.csf_ballon_dor_votes
  drop constraint if exists csf_ballon_dor_votes_edition_id_voter_member_id_rank_key;
alter table public.csf_ballon_dor_votes
  add constraint csf_ballon_dor_votes_edition_phase_voter_rank_key
  unique (edition_id, phase, voter_member_id, rank);

-- 4. Abstentions et révélations vues ----------------------------------------

create table if not exists public.csf_ballon_dor_abstentions (
  edition_id uuid not null references public.csf_ballon_dor_editions (id) on delete cascade,
  member_id uuid not null references public.csf_members (id) on delete cascade,
  phase text not null check (phase in ('player', 'admin')),
  created_at timestamptz not null default now(),
  primary key (edition_id, phase, member_id)
);

create table if not exists public.csf_ballon_dor_reveals (
  edition_id uuid not null references public.csf_ballon_dor_editions (id) on delete cascade,
  member_id uuid not null references public.csf_members (id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (edition_id, member_id)
);

alter table public.csf_ballon_dor_abstentions enable row level security;
alter table public.csf_ballon_dor_reveals enable row level security;

drop policy if exists csf_ballon_dor_abstentions_own on public.csf_ballon_dor_abstentions;
create policy csf_ballon_dor_abstentions_own on public.csf_ballon_dor_abstentions
  for select to authenticated using (member_id = (select auth.uid()));

drop policy if exists csf_ballon_dor_reveals_own on public.csf_ballon_dor_reveals;
create policy csf_ballon_dor_reveals_own on public.csf_ballon_dor_reveals
  for select to authenticated using (member_id = (select auth.uid()));

revoke all on table public.csf_ballon_dor_abstentions from anon, authenticated;
revoke all on table public.csf_ballon_dor_reveals from anon, authenticated;
grant select on table public.csf_ballon_dor_abstentions to authenticated;
grant select on table public.csf_ballon_dor_reveals to authenticated;

-- 5. Éligibilité -------------------------------------------------------------

/**
 * Un player vote s'il a pris part à un championnat principal de l'édition :
 * les cinq ligues et la Ligue des Champions. Le barrage ne donne pas de voix —
 * il distribue des places, il ne fait pas une saison.
 */
create or replace function public.csf_ballon_dor_eligible(p_member uuid, p_edition_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select exists (
      select 1
        from public.csf_ballon_dor_editions e
        left join public.csf_seasons anchor on anchor.id = e.anchor_season_id
        join public.csf_seasons s
          on (anchor.id is null or s.edition_no = anchor.edition_no)
        join public.csf_championships c on c.id = s.championship_id
        join public.csf_participations p on p.season_id = s.id
       where e.id = p_edition_id
         and p.member_id = p_member
         and p.status = 'active'
         and c.category = 'main'
         and c.kind = 'league'
         and c.name not ilike '%barrage%'
         and (anchor.id is null or s.status not in ('archived'))
    )
  ), false);
$$;

revoke execute on function public.csf_ballon_dor_eligible(uuid, uuid) from public, anon;

-- 6. Ouverture d'une édition -------------------------------------------------

create or replace function public.csf_open_ballon_dor(
  p_label text,
  p_candidates jsonb,
  p_anchor_season_id uuid default null,
  p_days int default 7
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_no int;
  v_days int := greatest(1, least(coalesce(p_days, 7), 30));
  v_count int;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_label), '') = '' then
    raise exception 'CSFMMPH: libellé obligatoire.' using errcode = 'check_violation';
  end if;

  v_count := coalesce(jsonb_array_length(p_candidates), 0);
  if v_count < 3 or v_count > 20 then
    raise exception 'CSFMMPH: trois à vingt nommés sont attendus (reçu %).', v_count
      using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from public.csf_ballon_dor_editions e
     where e.status in ('voting', 'admin_voting', 'closed')
  ) then
    raise exception 'CSFMMPH: une édition est déjà en cours.' using errcode = 'check_violation';
  end if;

  select coalesce(max(e.edition_no), 0) + 1 into v_no from public.csf_ballon_dor_editions e;

  insert into public.csf_ballon_dor_editions
    (edition_no, label, status, anchor_season_id, candidates_frozen_at, opens_at, closes_at, created_by)
  values (
    v_no, btrim(p_label), 'voting', p_anchor_season_id, now(), now(), now() + make_interval(days => v_days),
    (select auth.uid())
  )
  returning id into v_id;

  insert into public.csf_ballon_dor_candidates
    (edition_id, member_id, seed_rank, seed_rating, seed_matches, seed_coverage)
  select v_id,
         (item ->> 'memberId')::uuid,
         (item ->> 'rank')::int,
         (item ->> 'rating')::numeric,
         coalesce((item ->> 'matches')::int, 0),
         coalesce((item ->> 'coverage')::numeric, 0)
  from jsonb_array_elements(p_candidates) as item;

  perform public.csf_log_audit('ballon_dor.open', 'csf_ballon_dor_editions', v_id::text, null,
    jsonb_build_object('label', p_label, 'days', v_days, 'candidates', v_count));

  return v_id;
end;
$$;

grant execute on function public.csf_open_ballon_dor(text, jsonb, uuid, int) to authenticated;

-- 7. Bulletin top 3 ----------------------------------------------------------

drop function if exists public.csf_cast_ballon_dor_ballot(uuid, uuid[]);

create or replace function public.csf_cast_ballon_dor_ballot(p_edition_id uuid, p_ranking uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_voter uuid := (select auth.uid());
  v_phase text;
  v_weight numeric;
  v_distinct int;
  v_points int;
begin
  if v_voter is null then
    raise exception 'CSFMMPH: connexion requise.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;

  if v_edition.status = 'voting' then
    v_phase := 'player';
    if v_edition.closes_at is not null and now() > v_edition.closes_at then
      raise exception 'CSFMMPH: le vote des players est clos.' using errcode = 'check_violation';
    end if;
    if not public.csf_ballon_dor_eligible(v_voter, p_edition_id) then
      raise exception 'CSFMMPH: seuls les players engagés dans un championnat principal votent.'
        using errcode = 'insufficient_privilege';
    end if;
    v_weight := 1.00;
  elsif v_edition.status = 'admin_voting' then
    v_phase := 'admin';
    if v_edition.admin_closes_at is not null and now() > v_edition.admin_closes_at then
      raise exception 'CSFMMPH: le vote des ADM est clos.' using errcode = 'check_violation';
    end if;
    v_weight := public.csf_ballot_weight(v_voter);
    if v_weight <= 1.00 then
      raise exception 'CSFMMPH: ce tour est réservé aux ADM.' using errcode = 'insufficient_privilege';
    end if;
  else
    raise exception 'CSFMMPH: le vote n''est pas ouvert.' using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.csf_members m where m.id = v_voter and m.status = 'active') then
    raise exception 'CSFMMPH: seuls les members actifs votent.' using errcode = 'insufficient_privilege';
  end if;

  if array_length(p_ranking, 1) <> 3 then
    raise exception 'CSFMMPH: classez vos trois favoris.' using errcode = 'check_violation';
  end if;

  select count(distinct value) into v_distinct from unnest(p_ranking) as value;
  if v_distinct <> 3 then
    raise exception 'CSFMMPH: chaque nommé ne peut apparaître qu''une fois.' using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from unnest(p_ranking) as value
    where not exists (
      select 1 from public.csf_ballon_dor_candidates c
      where c.edition_id = p_edition_id and c.member_id = value
    )
  ) then
    raise exception 'CSFMMPH: un voté ne fait pas partie des nommés.' using errcode = 'check_violation';
  end if;

  if v_voter = any(p_ranking) then
    raise exception 'CSFMMPH: vous ne pouvez pas voter pour vous-même.' using errcode = 'check_violation';
  end if;

  delete from public.csf_ballon_dor_votes
   where edition_id = p_edition_id and phase = v_phase and voter_member_id = v_voter;

  insert into public.csf_ballon_dor_votes
    (edition_id, phase, voter_member_id, candidate_member_id, rank, weight)
  select p_edition_id, v_phase, v_voter, value, ordinality::int, v_weight
  from unnest(p_ranking) with ordinality as t(value, ordinality);

  delete from public.csf_ballon_dor_abstentions
   where edition_id = p_edition_id and phase = v_phase and member_id = v_voter;

  select sum(case rank when 1 then 5 when 2 then 3 else 1 end) into v_points
    from public.csf_ballon_dor_votes
   where edition_id = p_edition_id and phase = v_phase and voter_member_id = v_voter;

  perform public.csf_log_audit('ballon_dor.vote', 'csf_ballon_dor_editions', p_edition_id::text, null,
    jsonb_build_object('voter', v_voter, 'phase', v_phase, 'weight', v_weight));

  return jsonb_build_object('phase', v_phase, 'weight', v_weight, 'points', v_points);
end;
$$;

grant execute on function public.csf_cast_ballon_dor_ballot(uuid, uuid[]) to authenticated;

-- 8. Abstention --------------------------------------------------------------

create or replace function public.csf_ballon_dor_abstain(p_edition_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_voter uuid := (select auth.uid());
  v_phase text;
begin
  if v_voter is null then
    raise exception 'CSFMMPH: connexion requise.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;

  if v_edition.status = 'voting' then
    v_phase := 'player';
    if not public.csf_ballon_dor_eligible(v_voter, p_edition_id) then
      raise exception 'CSFMMPH: ce scrutin ne vous concerne pas.' using errcode = 'insufficient_privilege';
    end if;
  elsif v_edition.status = 'admin_voting' then
    v_phase := 'admin';
    if public.csf_ballot_weight(v_voter) <= 1.00 then
      raise exception 'CSFMMPH: ce tour est réservé aux ADM.' using errcode = 'insufficient_privilege';
    end if;
  else
    raise exception 'CSFMMPH: le vote n''est pas ouvert.' using errcode = 'check_violation';
  end if;

  delete from public.csf_ballon_dor_votes
   where edition_id = p_edition_id and phase = v_phase and voter_member_id = v_voter;

  insert into public.csf_ballon_dor_abstentions (edition_id, phase, member_id)
  values (p_edition_id, v_phase, v_voter)
  on conflict (edition_id, phase, member_id) do nothing;

  perform public.csf_log_audit('ballon_dor.abstain', 'csf_ballon_dor_editions', p_edition_id::text, null,
    jsonb_build_object('member', v_voter, 'phase', v_phase));

  return jsonb_build_object('phase', v_phase, 'abstained', true);
end;
$$;

grant execute on function public.csf_ballon_dor_abstain(uuid) to authenticated;

-- 9. Clôtures ----------------------------------------------------------------

/** Ferme le vote des players et ouvre celui des ADM (trois jours par défaut). */
create or replace function public.csf_ballon_dor_close_players(p_edition_id uuid, p_admin_days int default 3)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_days int := greatest(1, least(coalesce(p_admin_days, 3), 14));
begin
  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_is_principal()
     and (v_edition.closes_at is null or now() < v_edition.closes_at) then
    raise exception 'CSFMMPH: clôture réservée aux ADM principaux avant l''échéance.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_edition.status <> 'voting' then
    return jsonb_build_object('status', v_edition.status, 'changed', false);
  end if;

  update public.csf_ballon_dor_editions
     set status = 'admin_voting',
         admin_opens_at = now(),
         admin_closes_at = now() + make_interval(days => v_days)
   where id = p_edition_id;

  perform public.csf_log_audit('ballon_dor.close_players', 'csf_ballon_dor_editions', p_edition_id::text, null,
    jsonb_build_object('admin_days', v_days));

  return jsonb_build_object('status', 'admin_voting', 'changed', true, 'admin_days', v_days);
end;
$$;

grant execute on function public.csf_ballon_dor_close_players(uuid, int) to authenticated;

/** Ferme le vote des ADM : le dépouillement devient possible. */
create or replace function public.csf_ballon_dor_close_admins(p_edition_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
begin
  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_is_principal()
     and (v_edition.admin_closes_at is null or now() < v_edition.admin_closes_at) then
    raise exception 'CSFMMPH: clôture réservée aux ADM principaux avant l''échéance.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_edition.status <> 'admin_voting' then
    return jsonb_build_object('status', v_edition.status, 'changed', false);
  end if;

  update public.csf_ballon_dor_editions set status = 'closed' where id = p_edition_id;

  perform public.csf_log_audit('ballon_dor.close_admins', 'csf_ballon_dor_editions', p_edition_id::text, null, null);

  return jsonb_build_object('status', 'closed', 'changed', true);
end;
$$;

grant execute on function public.csf_ballon_dor_close_admins(uuid) to authenticated;

/** Compatibilité : l'ancienne clôture ferme désormais le tour des players. */
create or replace function public.csf_close_ballon_dor(p_edition_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.csf_ballon_dor_close_players(p_edition_id, 3);
end;
$$;

grant execute on function public.csf_close_ballon_dor(uuid) to authenticated;

-- 10. Classement composite ---------------------------------------------------

create or replace function public.csf_ballon_dor_ranking(p_edition_id uuid)
returns table (
  place int,
  member_id uuid,
  nickname text,
  community_code text,
  club text,
  vote_points numeric,
  player_points numeric,
  admin_points numeric,
  rating numeric,
  matches int,
  performance numeric,
  score numeric,
  firsts int,
  ballots int
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_status text;
  v_anchor text;
begin
  select e.status, anchor.edition_no into v_status, v_anchor
    from public.csf_ballon_dor_editions e
    left join public.csf_seasons anchor on anchor.id = e.anchor_season_id
   where e.id = p_edition_id;

  if v_status is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('closed', 'published') and not public.csf_is_principal() then
    raise exception 'CSFMMPH: dépouillement réservé aux ADM principaux avant la clôture.'
      using errcode = 'insufficient_privilege';
  end if;

  return query
  with votes as (
    select v.candidate_member_id as candidate,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight) as points,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight)
             filter (where v.phase = 'player') as player_points,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight)
             filter (where v.phase = 'admin') as admin_points,
           count(*) filter (where v.rank = 1) as firsts,
           count(distinct v.voter_member_id) as ballots
      from public.csf_ballon_dor_votes v
     where v.edition_id = p_edition_id
     group by v.candidate_member_id
  ),
  perf as (
    select p.member_id,
           sum(coalesce(st.points, 0))::numeric
             / greatest(sum(coalesce(st.played, 0)), 1) as points_per_match,
           sum(coalesce(st.goal_diff, 0))::numeric
             / greatest(sum(coalesce(st.played, 0)), 1) as diff_per_match,
           count(*) filter (where s.champion_participation_id = p.id) as titles,
           max(p.club_name_snapshot) as club
      from public.csf_participations p
      join public.csf_seasons s on s.id = p.season_id
      join public.csf_championships c on c.id = s.championship_id
      left join public.csf_season_stats st on st.participation_id = p.id
     where p.member_id in (
             select cand.member_id from public.csf_ballon_dor_candidates cand
              where cand.edition_id = p_edition_id
           )
       and c.category = 'main'
       and c.kind = 'league'
       and c.name not ilike '%barrage%'
       and (v_anchor is null or s.edition_no = v_anchor)
     group by p.member_id
  ),
  base as (
    select cand.member_id,
           m.nickname,
           m.community_code,
           cand.seed_rating,
           cand.seed_matches,
           coalesce(v.points, 0) as vote_points,
           coalesce(v.player_points, 0) as player_points,
           coalesce(v.admin_points, 0) as admin_points,
           coalesce(v.firsts, 0)::int as firsts,
           coalesce(v.ballots, 0)::int as ballots,
           coalesce(pr.club, 'Sans club') as club,
           least(1.0, greatest(0.0,
             0.55 * (coalesce(pr.points_per_match, 0) / 3.0)
           + 0.30 * ((coalesce(pr.diff_per_match, 0) + 3.0) / 6.0)
           + 0.15 * (least(coalesce(pr.titles, 0), 2) / 2.0)
           )) * 100 as performance
      from public.csf_ballon_dor_candidates cand
      join public.csf_members m on m.id = cand.member_id
      left join votes v on v.candidate = cand.member_id
      left join perf pr on pr.member_id = cand.member_id
     where cand.edition_id = p_edition_id
  ),
  scored as (
    select b.*,
           100.0 * b.vote_points / greatest(max(b.vote_points) over (), 1) as vote_norm,
           least(100.0, greatest(0.0, (b.seed_rating - 4.0) / 4.0 * 100.0)) as rating_norm
      from base b
  )
  select (row_number() over (
            order by 0.50 * scored.vote_norm + 0.30 * scored.rating_norm + 0.20 * scored.performance desc,
                     scored.vote_points desc, scored.seed_rating desc, scored.nickname
          ))::int,
         scored.member_id, scored.nickname, scored.community_code, scored.club,
         round(scored.vote_points, 2), round(scored.player_points, 2), round(scored.admin_points, 2),
         round(scored.seed_rating, 2), scored.seed_matches,
         round(scored.performance, 1),
         round(0.50 * scored.vote_norm + 0.30 * scored.rating_norm + 0.20 * scored.performance, 2),
         scored.firsts, scored.ballots
    from scored;
end;
$$;

grant execute on function public.csf_ballon_dor_ranking(uuid) to anon, authenticated;

-- 11. Publication ------------------------------------------------------------

create or replace function public.csf_publish_ballon_dor(p_edition_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_winner uuid;
  v_trophy uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if v_edition.status = 'published' then
    return v_edition.winner_member_id;
  end if;
  if v_edition.status = 'voting' then
    raise exception 'CSFMMPH: le vote des players est encore ouvert.' using errcode = 'check_violation';
  end if;
  if v_edition.status = 'admin_voting' then
    raise exception 'CSFMMPH: le vote des ADM est encore ouvert.' using errcode = 'check_violation';
  end if;

  select r.member_id into v_winner
    from public.csf_ballon_dor_ranking(p_edition_id) r
   order by r.place
   limit 1;

  if v_winner is null then
    raise exception 'CSFMMPH: aucun nommé, aucun lauréat.' using errcode = 'no_data_found';
  end if;

  update public.csf_ballon_dor_editions
     set status = 'published',
         winner_member_id = v_winner,
         published_at = now(),
         published_by = (select auth.uid())
   where id = p_edition_id;

  select t.id into v_trophy from public.csf_trophies t where t.code = 'ballon_dor';

  if v_trophy is not null and v_edition.anchor_season_id is not null then
    insert into public.csf_trophy_awards (trophy_id, season_id, member_id, awarded_by, note)
    values (v_trophy, v_edition.anchor_season_id, v_winner, (select auth.uid()), v_edition.label)
    on conflict (season_id, trophy_id, member_id) do nothing;
  end if;

  insert into public.csf_member_events (member_id, event_type, label, description)
  values (v_winner, 'ballon_dor', 'Ballon d’Or', v_edition.label);

  perform public.csf_notify(v_winner, 'honor', 'Ballon d’Or',
    'Vous remportez le ' || v_edition.label || '.', '/csfmmph/ballon-dor');

  perform public.csf_log_audit('ballon_dor.publish', 'csf_ballon_dor_editions', p_edition_id::text, null,
    jsonb_build_object('winner', v_winner, 'label', v_edition.label));

  return v_winner;
end;
$$;

grant execute on function public.csf_publish_ballon_dor(uuid) to authenticated;

-- 12. Révélation vue ---------------------------------------------------------

create or replace function public.csf_ballon_dor_mark_reveal(p_edition_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid := (select auth.uid());
begin
  if v_member is null then
    raise exception 'CSFMMPH: connexion requise.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from public.csf_ballon_dor_editions e
     where e.id = p_edition_id and e.status = 'published'
  ) then
    raise exception 'CSFMMPH: la révélation n''est pas publiée.' using errcode = 'check_violation';
  end if;

  insert into public.csf_ballon_dor_reveals (edition_id, member_id)
  values (p_edition_id, v_member)
  on conflict (edition_id, member_id) do nothing;
end;
$$;

grant execute on function public.csf_ballon_dor_mark_reveal(uuid) to authenticated;

-- 13. Ce que voit un membre connecté ----------------------------------------

create or replace function public.csf_ballon_dor_spotlight(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_nominees jsonb;
  v_own jsonb;
  v_rank jsonb;
  v_weight numeric;
begin
  if p_member is null then
    return jsonb_build_object('kind', 'none');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'memberId', cand.member_id,
           'nickname', m.nickname,
           'code', m.community_code,
           'club', coalesce(p.club, 'Sans club'),
           'rating', round(cand.seed_rating, 2),
           'matches', cand.seed_matches,
           'rank', cand.seed_rank
         ) order by cand.seed_rank), '[]'::jsonb)
    into v_nominees
    from public.csf_ballon_dor_candidates cand
    join public.csf_members m on m.id = cand.member_id
    left join lateral (
      select max(part.club_name_snapshot) as club
        from public.csf_participations part
       where part.member_id = cand.member_id
    ) p on true;

  -- 1. Tour des players.
  select * into v_edition
    from public.csf_ballon_dor_editions
   where status = 'voting'
   order by edition_no desc
   limit 1;

  if v_edition.id is not null
     and (v_edition.closes_at is null or now() <= v_edition.closes_at)
     and public.csf_ballon_dor_eligible(p_member, v_edition.id)
     and not exists (
       select 1 from public.csf_ballon_dor_votes v
        where v.edition_id = v_edition.id and v.phase = 'player' and v.voter_member_id = p_member
     )
     and not exists (
       select 1 from public.csf_ballon_dor_abstentions a
        where a.edition_id = v_edition.id and a.phase = 'player' and a.member_id = p_member
     )
  then
    return jsonb_build_object(
      'kind', 'vote',
      'phase', 'player',
      'editionId', v_edition.id,
      'label', v_edition.label,
      'closesAt', v_edition.closes_at,
      'nominees', v_nominees,
      'selfId', p_member
    );
  end if;

  -- 2. Tour des ADM.
  v_weight := public.csf_ballot_weight(p_member);

  select * into v_edition
    from public.csf_ballon_dor_editions
   where status = 'admin_voting'
   order by edition_no desc
   limit 1;

  if v_edition.id is not null
     and v_weight > 1.00
     and (v_edition.admin_closes_at is null or now() <= v_edition.admin_closes_at)
     and not exists (
       select 1 from public.csf_ballon_dor_votes v
        where v.edition_id = v_edition.id and v.phase = 'admin' and v.voter_member_id = p_member
     )
     and not exists (
       select 1 from public.csf_ballon_dor_abstentions a
        where a.edition_id = v_edition.id and a.phase = 'admin' and a.member_id = p_member
     )
  then
    return jsonb_build_object(
      'kind', 'admin_vote',
      'phase', 'admin',
      'editionId', v_edition.id,
      'label', v_edition.label,
      'closesAt', v_edition.admin_closes_at,
      'nominees', v_nominees,
      'selfId', p_member
    );
  end if;

  -- 3. Révélation : une seule fois par membre, sur les éditions récentes.
  select * into v_edition
    from public.csf_ballon_dor_editions e
   where e.status = 'published'
     and e.published_at > now() - interval '30 days'
     and not exists (
       select 1 from public.csf_ballon_dor_reveals r
        where r.edition_id = e.id and r.member_id = p_member
     )
   order by e.edition_no desc
   limit 1;

  if v_edition.id is not null then
    select jsonb_agg(jsonb_build_object(
             'position', r.place,
             'memberId', r.member_id,
             'nickname', r.nickname,
             'code', r.community_code,
             'club', r.club,
             'rating', r.rating,
             'matches', r.matches,
             'performance', r.performance,
             'votePoints', r.vote_points,
             'score', r.score
           ) order by r.place)
      into v_rank
      from public.csf_ballon_dor_ranking(v_edition.id) r
     where r.place <= 5;

    return jsonb_build_object(
      'kind', 'reveal',
      'editionId', v_edition.id,
      'label', v_edition.label,
      'publishedAt', v_edition.published_at,
      'top', coalesce(v_rank, '[]'::jsonb),
      'winner', v_rank -> 0
    );
  end if;

  return jsonb_build_object('kind', 'none');
end;
$$;

-- Le serveur seul décide ce qu'un membre voit : il passe l'identifiant du membre
-- et appelle la fonction avec la clé de service. Aucun navigateur ne peut donc
-- interroger l'état d'un autre membre.
revoke execute on function public.csf_ballon_dor_spotlight(uuid) from public, anon, authenticated;

-- 14. Compteurs d'administration --------------------------------------------

create or replace function public.csf_ballon_dor_attendance(p_edition_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_eligible int;
  v_players int;
  v_admins int;
  v_abstentions int;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;

  select count(*) into v_eligible
    from public.csf_members m
   where public.csf_ballon_dor_eligible(m.id, p_edition_id);

  select count(distinct voter_member_id) into v_players
    from public.csf_ballon_dor_votes
   where edition_id = p_edition_id and phase = 'player';

  select count(distinct voter_member_id) into v_admins
    from public.csf_ballon_dor_votes
   where edition_id = p_edition_id and phase = 'admin';

  select count(*) into v_abstentions
    from public.csf_ballon_dor_abstentions
   where edition_id = p_edition_id;

  return jsonb_build_object(
    'eligible', v_eligible,
    'playerBallots', v_players,
    'adminBallots', v_admins,
    'abstentions', v_abstentions
  );
end;
$$;

grant execute on function public.csf_ballon_dor_attendance(uuid) to authenticated;

-- 15. Cycle automatique : deux tours puis dépouillement composite -------------

create or replace function public.csf_auto_ballon_dor(
  p_candidates jsonb default null,
  p_label text default null,
  p_anchor_season_id uuid default null,
  p_days int default 7
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_closed int := 0;
  v_published int := 0;
  v_cancelled int := 0;
  v_opened uuid;
  v_edition public.csf_ballon_dor_editions;
  v_winner uuid;
  v_trophy uuid;
  v_no int;
  v_days int := greatest(1, least(coalesce(p_days, 7), 30));
  v_count int := coalesce(jsonb_array_length(p_candidates), 0);
  v_ready boolean := false;
begin
  -- 1. Le tour des players se ferme à l'échéance, celui des ADM s'ouvre.
  update public.csf_ballon_dor_editions
     set status = 'admin_voting',
         admin_opens_at = now(),
         admin_closes_at = now() + interval '3 days'
   where status = 'voting' and closes_at <= now();
  get diagnostics v_closed = row_count;

  -- 2. Le tour des ADM se ferme à l'échéance.
  update public.csf_ballon_dor_editions
     set status = 'closed'
   where status = 'admin_voting' and admin_closes_at <= now();

  -- 3. Dépouillement composite des éditions closes qui ont des bulletins.
  for v_edition in
    select e.* from public.csf_ballon_dor_editions e
     where e.status = 'closed'
       and exists (select 1 from public.csf_ballon_dor_votes v where v.edition_id = e.id)
     order by e.edition_no
  loop
    select r.member_id into v_winner
      from public.csf_ballon_dor_ranking(v_edition.id) r
     order by r.place
     limit 1;
    if v_winner is null then continue; end if;

    update public.csf_ballon_dor_editions
       set status = 'published', winner_member_id = v_winner, published_at = now()
     where id = v_edition.id;

    select t.id into v_trophy from public.csf_trophies t where t.code = 'ballon_dor';
    if v_trophy is not null and v_edition.anchor_season_id is not null then
      insert into public.csf_trophy_awards (trophy_id, season_id, member_id, note)
      values (v_trophy, v_edition.anchor_season_id, v_winner, v_edition.label)
      on conflict (season_id, trophy_id, member_id) do nothing;
    end if;

    insert into public.csf_hall_of_fame (member_id, category, induction_year, justification)
    values (v_winner, 'ballon_dor', extract(year from now())::int, v_edition.label)
    on conflict (member_id, category) do update
      set induction_year = excluded.induction_year,
          justification = excluded.justification;

    insert into public.csf_member_events (member_id, event_type, label, description)
    values (v_winner, 'ballon_dor', 'Ballon d’Or', v_edition.label);

    perform public.csf_notify(v_winner, 'honor', 'Ballon d’Or',
      'Vous remportez le ' || v_edition.label || '.', '/csfmmph/ballon-dor');

    perform public.csf_log_audit('ballon_dor.publish', 'csf_ballon_dor_editions', v_edition.id::text, null,
      jsonb_build_object('winner', v_winner, 'label', v_edition.label, 'automatic', true));

    v_published := v_published + 1;
  end loop;

  -- 4. Annulation des éditions restées sans aucun bulletin.
  update public.csf_ballon_dor_editions e
     set status = 'cancelled',
         note = coalesce(e.note || ' ', '') || 'Annulée : aucun bulletin.'
   where e.status in ('closed', 'admin_voting')
     and coalesce(e.admin_closes_at, e.closes_at) <= now() - interval '7 days'
     and not exists (select 1 from public.csf_ballon_dor_votes v where v.edition_id = e.id);
  get diagnostics v_cancelled = row_count;

  -- 5. Ouverture de l'édition suivante : les saisons lancées doivent être finies.
  if v_count between 3 and 20 and p_anchor_season_id is not null then
    select exists (
      select 1
        from public.csf_seasons anchor
       where anchor.id = p_anchor_season_id
         and anchor.status in ('completed', 'archived')
         and not exists (
           select 1 from public.csf_seasons sibling
            where sibling.edition_no = anchor.edition_no
              and sibling.status not in ('completed', 'archived', 'draft', 'registration')
         )
    ) into v_ready;
  end if;

  if v_ready
     and not exists (
       select 1 from public.csf_ballon_dor_editions
        where status in ('voting', 'admin_voting', 'closed')
     )
     and not exists (
       select 1 from public.csf_ballon_dor_editions where anchor_season_id = p_anchor_season_id
     )
  then
    select coalesce(max(e.edition_no), 0) + 1 into v_no from public.csf_ballon_dor_editions e;

    insert into public.csf_ballon_dor_editions
      (edition_no, label, status, anchor_season_id, candidates_frozen_at, opens_at, closes_at)
    values (
      v_no,
      coalesce(btrim(p_label), 'Ballon d’Or ' || extract(year from now())::int),
      'voting', p_anchor_season_id, now(), now(), now() + make_interval(days => v_days)
    )
    returning id into v_opened;

    insert into public.csf_ballon_dor_candidates
      (edition_id, member_id, seed_rank, seed_rating, seed_matches, seed_coverage)
    select v_opened,
           (item ->> 'memberId')::uuid,
           (item ->> 'rank')::int,
           (item ->> 'rating')::numeric,
           coalesce((item ->> 'matches')::int, 0),
           coalesce((item ->> 'coverage')::numeric, 0)
    from jsonb_array_elements(p_candidates) as item;

    perform public.csf_log_audit('ballon_dor.open', 'csf_ballon_dor_editions', v_opened::text, null,
      jsonb_build_object('label', p_label, 'candidates', v_count, 'automatic', true));
  end if;

  return jsonb_build_object(
    'closed', v_closed,
    'published', v_published,
    'cancelled', v_cancelled,
    'opened', v_opened
  );
end;
$$;

revoke execute on function public.csf_auto_ballon_dor(jsonb, text, uuid, int) from public, anon, authenticated;

-- 16. Push : la révélation se déclenche à la publication ---------------------

create or replace function public.csf_push_on_ballon_dor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.csf_push_enqueue(
      array[new.winner_member_id],
      'hall',
      'Ballon d’Or',
      'Vous remportez le ' || new.label || '.',
      '/csfmmph/ballon-dor'
    );
  exception when others then null;
  end;
  return new;
end;
$$;

drop trigger if exists csf_push_ballon_dor on public.csf_ballon_dor_editions;
create trigger csf_push_ballon_dor
  after update of status on public.csf_ballon_dor_editions
  for each row
  when (new.status = 'published' and old.status <> 'published' and new.winner_member_id is not null)
  execute function public.csf_push_on_ballon_dor();

commit;
