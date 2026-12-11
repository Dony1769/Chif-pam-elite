-- CSFMMPH — podium et classement final officiel.

begin;

create or replace function public.csf_season_podium_v2(p_season_id uuid)
returns table (champion uuid, runner_up uuid, third_place uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  v_final public.csf_ties;
  v_third public.csf_ties;
  v_match public.csf_matches;
begin
  select coalesce(
    (select p.phase_type from public.csf_season_phases p
      where p.season_id = p_season_id and p.phase_type in ('knockout', 'playoff')
      order by p.ordinal desc limit 1),
    (select s.settings_snapshot ->> 'legacy_kind' from public.csf_seasons s where s.id = p_season_id)
  ) into v_kind;

  if exists (
    select 1 from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('knockout', 'playoff')
  ) then
    select t.* into v_final from public.csf_ties t
    join public.csf_season_phases p on p.id = t.phase_id
    where p.season_id = p_season_id and p.phase_type in ('knockout', 'playoff')
      and t.bracket_slot = 1 and t.winner_participation_id is not null
    order by p.ordinal desc limit 1;
    if v_final.id is null then
      select m.* into v_match from public.csf_matches m
      join public.csf_season_phases p on p.id = m.phase_id
      where p.season_id = p_season_id and m.stage in ('knockout', 'playoff')
        and m.bracket_slot = 1 and m.status in ('validated', 'forfeit')
      order by p.ordinal desc limit 1;
      if v_match.id is not null then
        champion := v_match.winner_participation_id;
        runner_up := case when champion = v_match.home_participation_id
                          then v_match.away_participation_id
                          else v_match.home_participation_id end;
      end if;
    else
      champion := v_final.winner_participation_id;
      runner_up := case when champion = v_final.home_participation_id
                        then v_final.away_participation_id
                        else v_final.home_participation_id end;
    end if;

    select t.* into v_third from public.csf_ties t
    join public.csf_season_phases p on p.id = t.phase_id
    where p.season_id = p_season_id and p.phase_type = 'placement'
      and t.bracket_slot = 1 and t.winner_participation_id is not null
    limit 1;
    if v_third.id is not null then
      third_place := v_third.winner_participation_id;
    end if;
    return next;
    return;
  end if;

  if v_kind in ('league_single', 'league_double') then
    select st.participation_id into champion
    from public.csf_season_standings(p_season_id) st where st."position" = 1;
    select st.participation_id into runner_up
    from public.csf_season_standings(p_season_id) st where st."position" = 2;
    select st.participation_id into third_place
    from public.csf_season_standings(p_season_id) st where st."position" = 3;
    return next;
    return;
  end if;

  select st.participation_id into champion
  from public.csf_phase_standings((
    select p.id from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('league', 'group')
    order by p.ordinal limit 1
  )) st where st."position" = 1;
  select st.participation_id into runner_up
  from public.csf_phase_standings((
    select p.id from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('league', 'group')
    order by p.ordinal limit 1
  )) st where st."position" = 2;
  select st.participation_id into third_place
  from public.csf_phase_standings((
    select p.id from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('league', 'group')
    order by p.ordinal limit 1
  )) st where st."position" = 3;
  return next;
end;
$$;
revoke all on function public.csf_season_podium_v2(uuid) from public, anon;
grant execute on function public.csf_season_podium_v2(uuid) to authenticated;

create or replace function public.csf_compute_final_ranking(p_season_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_champ uuid;
  v_runner uuid;
  v_third uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: calcul final réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  perform public.csf_assert_season_editable(p_season_id);
  select champion, runner_up, third_place into v_champ, v_runner, v_third
  from public.csf_season_podium_v2(p_season_id);

  delete from public.csf_season_final_ranking where season_id = p_season_id;

  with parts as (
    select p.id, p.member_id, m.nickname,
           coalesce(st.points, 0) as points,
           coalesce(st.goal_diff, 0) as goal_diff,
           coalesce(st.goals_for, 0) as goals_for,
           coalesce(st.played, 0) as played,
           coalesce(st.wins, 0) as wins,
           coalesce(st.draws, 0) as draws,
           coalesce(st.losses, 0) as losses,
           coalesce(st.goals_against, 0) as goals_against,
           (select g.name from public.csf_phase_entries e
             join public.csf_phase_groups g on g.id = e.group_id
             where e.participation_id = p.id order by e.created_at limit 1) as group_name
    from public.csf_participations p
    join public.csf_members m on m.id = p.member_id
    left join public.csf_participation_stats st on st.participation_id = p.id
    where p.season_id = p_season_id and p.status = 'active'
  ),
  ranked as (
    select parts.*,
      row_number() over (
        order by
          case when id = v_champ then 0
               when id = v_runner then 1
               when id = v_third then 2
               else 3 end,
          points desc, goal_diff desc, goals_for desc, lower(nickname) asc
      ) as pos
    from parts
  )
  insert into public.csf_season_final_ranking
    (season_id, participation_id, position, group_name, phase_reached,
     played, wins, draws, losses, goals_for, goals_against, points, is_champion)
  select p_season_id, id, pos, group_name,
         case when id = v_champ then 'champion'
              when id = v_runner then 'finaliste'
              when id = v_third then 'troisième'
              else 'participant' end,
         played, wins, draws, losses, goals_for, goals_against, points,
         (id = v_champ)
  from ranked;
end;
$$;
revoke all on function public.csf_compute_final_ranking(uuid) from public, anon, authenticated;

commit;
