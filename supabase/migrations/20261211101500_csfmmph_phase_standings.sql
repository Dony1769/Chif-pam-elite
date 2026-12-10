-- CSFMMPH — classements par phase et par groupe.

begin;

create or replace function public.csf_phase_standings(p_phase_id uuid)
returns table (
  "position" int, participation_id uuid, member_id uuid, nickname text,
  community_code text, display_name text, club_name text, logo_path text,
  group_id uuid, group_name text,
  played int, wins int, draws int, losses int,
  goals_for int, goals_against int, goal_diff int, points int, h2h_points int
)
language sql stable security invoker as $$
with phase_cfg as (
  select p.id, p.season_id, p.settings,
         s.settings_snapshot as season_settings,
         coalesce((p.settings ->> 'points_win')::int,
                  (s.settings_snapshot ->> 'points_win')::int, 3) as pw,
         coalesce((p.settings ->> 'points_draw')::int,
                  (s.settings_snapshot ->> 'points_draw')::int, 1) as pd,
         coalesce((p.settings ->> 'points_loss')::int,
                  (s.settings_snapshot ->> 'points_loss')::int, 0) as pl,
         coalesce(p.settings -> 'tiebreakers',
                  s.settings_snapshot -> 'tiebreakers',
                  '["points","h2h","goal_diff","goals_for","wins"]'::jsonb) as tb
  from public.csf_season_phases p
  join public.csf_seasons s on s.id = p.season_id
  where p.id = p_phase_id
),
entries as (
  select e.id, e.participation_id, e.group_id, p.member_id, m.nickname,
         m.community_code, p.display_name, p.club_name_snapshot as club_name,
         coalesce(a.storage_path, p.club_logo_path_snapshot) as logo_path
  from public.csf_phase_entries e
  join public.csf_participations p on p.id = e.participation_id
  join public.csf_members m on m.id = p.member_id
  left join public.csf_participation_assets a on a.id = p.logo_asset_id
  where e.phase_id = p_phase_id and e.status = 'active'
),
outcomes as (
  select m.id as match_id, m.group_id, m.home_participation_id as participation_id,
         m.away_participation_id as opponent_id, r.home_score as goals_for,
         r.away_score as goals_against
  from public.csf_matches m
  join public.csf_match_results r on r.match_id = m.id and r.is_current
  where m.phase_id = p_phase_id and m.status in ('validated', 'forfeit')
    and m.home_participation_id is not null and m.away_participation_id is not null
  union all
  select m.id, m.group_id, m.away_participation_id,
         m.home_participation_id, r.away_score, r.home_score
  from public.csf_matches m
  join public.csf_match_results r on r.match_id = m.id and r.is_current
  where m.phase_id = p_phase_id and m.status in ('validated', 'forfeit')
    and m.home_participation_id is not null and m.away_participation_id is not null
),
agg as (
  select e.id,
    count(o.match_id)::int as played,
    count(*) filter (where o.goals_for > o.goals_against)::int as wins,
    count(*) filter (where o.goals_for = o.goals_against)::int as draws,
    count(*) filter (where o.goals_for < o.goals_against)::int as losses,
    coalesce(sum(o.goals_for), 0)::int as goals_for,
    coalesce(sum(o.goals_against), 0)::int as goals_against
  from entries e
  left join outcomes o on o.participation_id = e.participation_id
  group by e.id
),
scored as (
  select e.*, a.played, a.wins, a.draws, a.losses, a.goals_for, a.goals_against,
         (a.wins * c.pw + a.draws * c.pd + a.losses * c.pl)::int as pts
  from entries e join agg a on a.id = e.id cross join phase_cfg c
),
h2h as (
  select s.id,
    coalesce((
      select sum(case when o.goals_for > o.goals_against then 3
                      when o.goals_for = o.goals_against then 1 else 0 end)
      from outcomes o
      join scored s2 on s2.participation_id = o.opponent_id
      where o.participation_id = s.participation_id
        and s2.pts = s.pts and s2.group_id is not distinct from s.group_id
    ), 0)::int as h2h_points
  from scored s
),
keyed as (
  select s.*, h.h2h_points,
    (select array_agg(
       case t.value
         when 'points' then s.pts::numeric
         when 'h2h' then h.h2h_points::numeric
         when 'goal_diff' then (s.goals_for - s.goals_against)::numeric
         when 'goals_for' then s.goals_for::numeric
         when 'wins' then s.wins::numeric
         when 'fewest_conceded' then (-s.goals_against)::numeric
         else 0::numeric end
       order by t.ord)
     from jsonb_array_elements_text((select tb from phase_cfg)) with ordinality as t(value, ord)
    ) as sort_key
  from scored s join h2h h on h.id = s.id
),
ranked as (
  select k.*,
    row_number() over (
      partition by k.group_id
      order by k.sort_key desc, lower(k.nickname) asc
    ) as pos
  from keyed k
)
select r.pos::int, r.participation_id, r.member_id, r.nickname, r.community_code,
       r.display_name, r.club_name, r.logo_path, r.group_id, g.name,
       r.played, r.wins, r.draws, r.losses, r.goals_for, r.goals_against,
       (r.goals_for - r.goals_against)::int, r.pts, r.h2h_points
from ranked r
left join public.csf_phase_groups g on g.id = r.group_id
order by g.ordinal nulls first, r.pos;
$$;
grant execute on function public.csf_phase_standings(uuid) to anon, authenticated;

commit;
