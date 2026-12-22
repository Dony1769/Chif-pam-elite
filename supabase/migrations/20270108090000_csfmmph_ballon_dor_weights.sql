-- Ballon d'Or : score final rééquilibré.
--
-- 35 % vote, 30 % note, 35 % performance. Le vote garde le plus grand poids
-- unique, mais il ne peut plus décider seul : un lauréat sans performances ni
-- note ne passe plus devant un joueur complet. La note et la performance pèsent
-- désormais le même poids à elles deux qu'avant (50 %), et le vote recule de
-- 15 points au profit de la performance.
--
-- Seule la pondération change : les sous-poids de la performance (0,55 points
-- par match, 0,30 différence de buts, 0,15 titres) et la normalisation du vote
-- (meilleur total ramené à 100) sont inchangés.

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
            order by 0.35 * scored.vote_norm + 0.30 * scored.rating_norm + 0.35 * scored.performance desc,
                     scored.vote_points desc, scored.seed_rating desc, scored.nickname
          ))::int,
         scored.member_id, scored.nickname, scored.community_code, scored.club,
         round(scored.vote_points, 2), round(scored.player_points, 2), round(scored.admin_points, 2),
         round(scored.seed_rating, 2), scored.seed_matches,
         round(scored.performance, 1),
         round(0.35 * scored.vote_norm + 0.30 * scored.rating_norm + 0.35 * scored.performance, 2),
         scored.firsts, scored.ballots
    from scored;
end;
$$;

grant execute on function public.csf_ballon_dor_ranking(uuid) to anon, authenticated;
