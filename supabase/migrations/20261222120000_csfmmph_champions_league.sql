-- CSFMMPH — Ligue des Champions : repêchage des meilleurs troisièmes et
-- ordre officiel de départage pour tous les championnats.
--
-- 1. `best_thirds` (0-8) est accepté dans les plans de phase de groupes.
-- 2. Classements : points, confrontation directe (points puis différence),
--    différence de buts, victoires, buts marqués, buts encaissés.

begin;

create or replace function public.csf_validate_format_plan(p_plan jsonb)
returns void language plpgsql immutable as $$
declare
  v_phase jsonb;
  v_code text;
  v_type text;
  v_codes text[] := array[]::text[];
  v_count int := 0;
  v_groups int;
  v_qualifiers int;
  v_best_thirds int;
  v_total int;
begin
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    raise exception 'CSFMMPH: plan de compétition invalide.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_plan -> 'phases') <> 'array'
     or jsonb_array_length(p_plan -> 'phases') < 1 then
    raise exception 'CSFMMPH: au moins une phase est requise.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_plan -> 'phases') > 12 then
    raise exception 'CSFMMPH: douze phases maximum.' using errcode = 'check_violation';
  end if;

  for v_phase in select value from jsonb_array_elements(p_plan -> 'phases') loop
    v_count := v_count + 1;
    v_code := nullif(btrim(coalesce(v_phase ->> 'code', '')), '');
    v_type := nullif(btrim(coalesce(v_phase ->> 'type', '')), '');
    if v_code is null then
      raise exception 'CSFMMPH: chaque phase doit avoir un code.' using errcode = 'check_violation';
    end if;
    if v_code = any(v_codes) then
      raise exception 'CSFMMPH: code de phase dupliqué (%).', v_code using errcode = 'check_violation';
    end if;
    v_codes := array_append(v_codes, v_code);
    if v_type is null or v_type not in ('league', 'group', 'knockout', 'playoff', 'placement') then
      raise exception 'CSFMMPH: type de phase inconnu (%).', coalesce(v_type, 'null') using errcode = 'check_violation';
    end if;
    if v_type = 'group' then
      v_groups := coalesce((v_phase ->> 'groups')::int, 0);
      v_qualifiers := coalesce((v_phase ->> 'qualifiers_per_group')::int, 0);
      v_best_thirds := coalesce((v_phase ->> 'best_thirds')::int, 0);
      if v_groups < 1 then
        raise exception 'CSFMMPH: au moins un groupe est requis.' using errcode = 'check_violation';
      end if;
      if v_groups > 12 then
        raise exception 'CSFMMPH: douze groupes maximum.' using errcode = 'check_violation';
      end if;
      if v_qualifiers < 1 then
        raise exception 'CSFMMPH: qualifiés par groupe invalides.' using errcode = 'check_violation';
      end if;
      if v_best_thirds < 0 or v_best_thirds > 8 then
        raise exception 'CSFMMPH: repêchage des meilleurs troisièmes entre 0 et 8.' using errcode = 'check_violation';
      end if;
      v_total := v_groups * v_qualifiers + v_best_thirds;
      if v_best_thirds > 0 and v_total > 0 and (v_total & (v_total - 1)) <> 0 then
        raise exception 'CSFMMPH: groupes + repêchage doivent former une puissance de 2.' using errcode = 'check_violation';
      end if;
    end if;
    if v_type in ('knockout', 'playoff', 'placement') then
      if (v_phase ->> 'two_legged') is not null
         and jsonb_typeof(v_phase -> 'two_legged') <> 'boolean' then
        raise exception 'CSFMMPH: paramètre aller-retour invalide.' using errcode = 'check_violation';
      end if;
      if (v_phase ->> 'third_place') is not null
         and jsonb_typeof(v_phase -> 'third_place') <> 'boolean' then
        raise exception 'CSFMMPH: paramètre troisième place invalide.' using errcode = 'check_violation';
      end if;
    end if;
    if v_type = 'placement' and v_count = 1 then
      raise exception 'CSFMMPH: une phase de classement ne peut pas être la première.' using errcode = 'check_violation';
    end if;
  end loop;

  if p_plan ? 'links' and jsonb_typeof(p_plan -> 'links') <> 'array' then
    raise exception 'CSFMMPH: liens de phases invalides.' using errcode = 'check_violation';
  end if;
end;
$$;
grant execute on function public.csf_validate_format_plan(jsonb) to authenticated;

-- Classement par phase et par groupe -----------------------------------------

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
                  '["points","h2h","h2h_diff","goal_diff","wins","goals_for","fewest_conceded"]'::jsonb) as tb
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
         coalesce(h.points, 0)::int as h2h_points,
         coalesce(h.diff, 0)::int as h2h_diff
  from scored s
  cross join phase_cfg c
  left join lateral (
    select sum(case when o.goals_for > o.goals_against then c.pw
                    when o.goals_for = o.goals_against then c.pd
                    else c.pl end) as points,
           sum(o.goals_for - o.goals_against) as diff
    from outcomes o
    join scored s2 on s2.participation_id = o.opponent_id
    where o.participation_id = s.participation_id
      and s2.pts = s.pts
      and s2.group_id is not distinct from s.group_id
  ) h on true
),
keyed as (
  select s.*, h.h2h_points, h.h2h_diff,
    (select array_agg(
       case t.value
         when 'points' then s.pts::numeric
         when 'h2h' then h.h2h_points::numeric
         when 'h2h_diff' then h.h2h_diff::numeric
         when 'goal_diff' then (s.goals_for - s.goals_against)::numeric
         when 'goals_for' then s.goals_for::numeric
         when 'wins' then s.wins::numeric
         when 'fewest_conceded' then (-s.goals_against)::numeric
         when 'goals_against' then (-s.goals_against)::numeric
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

-- Classement d'une saison (formats sans phases) ------------------------------

create or replace function public.csf_season_standings(p_season_id uuid)
returns table (
  "position" int, participation_id uuid, member_id uuid, nickname text,
  community_code text, display_name text, logo_path text,
  played int, wins int, draws int, losses int,
  goals_for int, goals_against int, goal_diff int, points int, h2h_points int
)
language sql stable security invoker as $$
with cfg as (
  select
    coalesce((s.settings_snapshot ->> 'points_win')::int, 3) as pw,
    coalesce((s.settings_snapshot ->> 'points_draw')::int, 1) as pd,
    coalesce((s.settings_snapshot ->> 'points_loss')::int, 0) as pl,
    coalesce(s.settings_snapshot -> 'tiebreakers',
      '["points","h2h","h2h_diff","goal_diff","wins","goals_for","fewest_conceded"]'::jsonb) as tb
  from public.csf_seasons s where s.id = p_season_id
),
parts as (
  select p.id, p.member_id, m.nickname, m.community_code, p.display_name,
         a.storage_path as logo_path
  from public.csf_participations p
  join public.csf_members m on m.id = p.member_id
  left join public.csf_participation_assets a on a.id = p.logo_asset_id
  where p.season_id = p_season_id and p.status = 'active'
),
agg as (
  select parts.id,
    count(o.match_id)::int as played,
    count(*) filter (where o.goals_for > o.goals_against)::int as wins,
    count(*) filter (where o.goals_for = o.goals_against)::int as draws,
    count(*) filter (where o.goals_for < o.goals_against)::int as losses,
    coalesce(sum(o.goals_for), 0)::int as goals_for,
    coalesce(sum(o.goals_against), 0)::int as goals_against
  from parts
  left join public.csf_match_outcomes o
    on o.participation_id = parts.id and o.season_id = p_season_id
  group by parts.id
),
scored as (
  select parts.*, agg.played, agg.wins, agg.draws, agg.losses,
         agg.goals_for, agg.goals_against,
         (agg.wins * cfg.pw + agg.draws * cfg.pd + agg.losses * cfg.pl)::int as pts
  from parts join agg on agg.id = parts.id cross join cfg
),
h2h as (
  select s.id,
         coalesce(h.points, 0)::int as h2h_points,
         coalesce(h.diff, 0)::int as h2h_diff
  from scored s
  cross join cfg c
  left join lateral (
    select sum(case when o.goals_for > o.goals_against then c.pw
                    when o.goals_for = o.goals_against then c.pd
                    else c.pl end) as points,
           sum(o.goals_for - o.goals_against) as diff
    from public.csf_match_outcomes o
    join scored s2 on s2.id = o.opponent_id
    where o.participation_id = s.id and o.season_id = p_season_id
      and s2.pts = s.pts
  ) h on true
),
keyed as (
  select s.*, h.h2h_points, h.h2h_diff,
    (
      select array_agg(
        case t.value
          when 'points' then s.pts::numeric
          when 'h2h' then h.h2h_points::numeric
          when 'h2h_diff' then h.h2h_diff::numeric
          when 'goal_diff' then (s.goals_for - s.goals_against)::numeric
          when 'goals_for' then s.goals_for::numeric
          when 'wins' then s.wins::numeric
          when 'fewest_conceded' then (-s.goals_against)::numeric
          when 'goals_against' then (-s.goals_against)::numeric
          else 0::numeric
        end
        order by t.ord
      )
      from jsonb_array_elements_text(
        coalesce((select tb from cfg), '["points","h2h","h2h_diff","goal_diff","wins","goals_for","fewest_conceded"]'::jsonb)
      ) with ordinality as t(value, ord)
    ) as sort_key
  from scored s join h2h h on h.id = s.id
),
ranked as (
  select k.*, row_number() over (order by k.sort_key desc, lower(k.nickname) asc) as pos
  from keyed k
)
select pos::int as "position", id, member_id, nickname, community_code, display_name, logo_path,
       played, wins, draws, losses, goals_for, goals_against,
       (goals_for - goals_against)::int, pts, h2h_points
from ranked
order by pos;
$$;
grant execute on function public.csf_season_standings(uuid) to anon, authenticated;

commit;
