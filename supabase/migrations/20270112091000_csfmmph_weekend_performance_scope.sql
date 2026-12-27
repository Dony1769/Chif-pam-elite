-- CSFMMPH — périmètre du Week-end Challenge dans la performance Ballon d'Or.
--
-- Son poids reste inférieur à celui d'une ligue : 0,45 par match, contre 1,00
-- pour les cinq ligues principales et la Ligue des Champions. Les autres
-- compétitions hors cycle, ainsi que le barrage, restent exclus. Le calcul est
-- pondéré par les matchs joués, sans gonfler le volume d'un joueur qui aurait
-- seulement disputé le tournoi.
--
-- Le Week-end Challenge a sa propre numérotation d'édition (`1`) et ne partage
-- donc pas l'`edition_no` de la saison principale. On retient sa saison la plus
-- récente non archivée, créée avant la clôture de l'édition, comme le fait
-- `loadChampionshipPage` au moment de la nomination.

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
  weekend_season as (
    select s.id
      from public.csf_seasons s
      join public.csf_championships c2 on c2.id = s.championship_id
      join public.csf_ballon_dor_editions e on e.id = p_edition_id
     where c2.slug = 'week-end-challenge'
       and s.status <> 'archived'
       and s.created_at <= coalesce(e.closes_at, now())
     order by case s.status
                when 'running' then 0
                when 'scheduled' then 1
                when 'registration' then 2
                when 'ready_to_close' then 3
                when 'suspended' then 4
                when 'completed' then 5
                when 'draft' then 6
                else 7
              end,
              coalesce(s.start_date, s.created_at::date) desc,
              s.created_at desc
     limit 1
  ),
  perf as (
    select p.member_id,
           sum(coalesce(st.points, 0) * w.weight)::numeric
             / greatest(sum(coalesce(st.played, 0) * w.weight), 1) as points_per_match,
           sum(coalesce(st.goals_for, 0) * w.weight)::numeric
             / greatest(sum(coalesce(st.played, 0) * w.weight), 1) as goals_for_per_match,
           sum(coalesce(st.goals_against, 0) * w.weight)::numeric
             / greatest(sum(coalesce(st.played, 0) * w.weight), 1) as goals_against_per_match,
           sum(coalesce(st.played, 0) * w.weight)::numeric as weighted_played,
           max(p.club_name_snapshot) as club
      from public.csf_participations p
      join public.csf_seasons s on s.id = p.season_id
      join public.csf_championships c on c.id = s.championship_id
      left join public.csf_season_stats st on st.participation_id = p.id
      cross join lateral (
        select case
          when c.category = 'main'
           and c.kind = 'league'
           and c.name not ilike '%barrage%' then 1.00
          when c.slug = 'week-end-challenge' then 0.45
          else 0.00
        end as weight
      ) w
     where p.member_id in (
             select cand.member_id from public.csf_ballon_dor_candidates cand
              where cand.edition_id = p_edition_id
           )
       and w.weight > 0
       and (
         (
           c.category = 'main'
           and c.kind = 'league'
           and c.name not ilike '%barrage%'
           and (v_anchor is null or s.edition_no = v_anchor)
         )
         or (
           c.slug = 'week-end-challenge'
           and s.id = (select id from weekend_season)
         )
       )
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
             when coalesce(pr.weighted_played, 0) > 0 then
               round(100.0 * (
                 0.75 * (
                   0.45 * least(1.0, pr.points_per_match / 3.0)
                 + 0.30 * least(1.0, least(pr.goals_for_per_match, 4.0) / 4.0)
                 + 0.25 * least(1.0, greatest(0.0, 1.0 - least(pr.goals_against_per_match, 4.0) / 4.0))
                 )
               + 0.25 * least(1.0, pr.weighted_played / 15.0)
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
  'Classement final : 35 % vote, 25 % note, 30 % performance (Week-end Challenge à 0,45), 10 % palmarès.';
