-- CSFMMPH — modèle de valeur v2
--
-- 1. Éligibilité : une édition ancrée sur une saison archivée reste ouverte au
--    vote. Le filtre `archived` ne sert qu'aux éditions sans ancre.
-- 2. Classement du Ballon d'Or : performance 45/30/25 (résultat / attaque /
--    défense) + volume, palmarès 10 %, notes 25 %, vote 35 %. Le classement
--    expose désormais le palmarès pour que l'écran montre les quatre composantes.
-- 3. Publication manuelle : intronisation au Hall of Fame et garde `closed`.
--
-- Les formules TS correspondantes vivent dans `src/lib/csfmmph/ratings.ts`,
-- `src/lib/csfmmph/honours.ts` et `src/lib/csfmmph/ballon-dor.ts`.

-- 1. Éligibilité -------------------------------------------------------------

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
         and (anchor.id is not null or s.status not in ('archived'))
    )
  ), false);
$$;

revoke execute on function public.csf_ballon_dor_eligible(uuid, uuid) from public, anon;
grant execute on function public.csf_ballon_dor_eligible(uuid, uuid) to authenticated, service_role;

comment on function public.csf_ballon_dor_eligible(uuid, uuid) is
  'Un player vote s''il a une participation active dans une ligue principale ou la LdC de l''édition. Une édition ancrée accepte les saisons archivées.';

-- 2. Classement --------------------------------------------------------------

drop function if exists public.csf_ballon_dor_ranking(uuid);

create function public.csf_ballon_dor_ranking(p_edition_id uuid)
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
  honours numeric,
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
           sum(coalesce(st.points, 0))::numeric as points,
           sum(coalesce(st.played, 0))::numeric as played,
           sum(coalesce(st.goals_for, 0))::numeric as goals_for,
           sum(coalesce(st.goals_against, 0))::numeric as goals_against,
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
           case
             when coalesce(pr.played, 0) > 0 then
               round(100.0 * (
                 0.75 * (
                   0.45 * least(1.0, (pr.points / pr.played) / 3.0)
                 + 0.30 * least(1.0, least(pr.goals_for / pr.played, 4.0) / 4.0)
                 + 0.25 * least(1.0, greatest(0.0, 1.0 - least(pr.goals_against / pr.played, 4.0) / 4.0))
                 )
               + 0.25 * least(1.0, pr.played / 15.0)
               ), 1)
             else 0
           end as performance,
           coalesce((
             select least(100.0,
               30.0 * coalesce((h ->> 'goldenBoots')::numeric, 0)
             + 20.0 * coalesce((h ->> 'bestDefences')::numeric, 0)
             + 12.0 * coalesce((h ->> 'leagueTopScorers')::numeric, 0)
             + 10.0 * coalesce((h ->> 'leagueBestDefences')::numeric, 0)
             + 10.0 * coalesce((h ->> 'titles')::numeric, 0)
             +  8.0 * coalesce((h ->> 'cups')::numeric, 0)
             +  5.0 * coalesce((h ->> 'mvp')::numeric, 0)
             +  5.0 * coalesce((h ->> 'revelation')::numeric, 0)
             )
               from jsonb_array_elements(
                 public.csf_member_honours(array[cand.member_id], v_anchor)
               ) h
           ), 0) as honours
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
            order by 0.35 * scored.vote_norm + 0.25 * scored.rating_norm
                   + 0.30 * scored.performance + 0.10 * scored.honours desc,
                     scored.vote_points desc, scored.seed_rating desc,
                     scored.performance desc, scored.nickname
          ))::int,
         scored.member_id, scored.nickname, scored.community_code, scored.club,
         round(scored.vote_points, 2), round(scored.player_points, 2), round(scored.admin_points, 2),
         round(scored.seed_rating, 2), scored.seed_matches,
         round(scored.performance, 1), round(scored.honours, 1),
         round(0.35 * scored.vote_norm + 0.25 * scored.rating_norm
             + 0.30 * scored.performance + 0.10 * scored.honours, 2),
         scored.firsts, scored.ballots
    from scored;
end;
$$;

grant execute on function public.csf_ballon_dor_ranking(uuid) to anon, authenticated;

comment on function public.csf_ballon_dor_ranking(uuid) is
  'Classement final : 35 % vote, 25 % note, 30 % performance, 10 % palmarès.';

-- 3. Publication manuelle ----------------------------------------------------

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
  if v_edition.status <> 'closed' then
    raise exception 'CSFMMPH: la publication exige une édition close.' using errcode = 'check_violation';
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

  insert into public.csf_hall_of_fame (member_id, category, induction_year, justification, approved_by)
  values (v_winner, 'ballon_dor', extract(year from now())::int, v_edition.label, (select auth.uid()))
  on conflict (member_id, category) do update
    set induction_year = excluded.induction_year,
        justification = excluded.justification,
        approved_by = excluded.approved_by;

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
