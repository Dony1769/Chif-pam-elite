-- CSFMMPH — podium : refus d'une saison inexistante.
-- csf_season_podium_v2 renvoyait une ligne de NULL pour un UUID inconnu,
-- contrairement à csf_season_podium. Ce garde-fou aligne les deux fonctions.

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
  if not exists (select 1 from public.csf_seasons s where s.id = p_season_id) then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;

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
    if third_place is null then
      select m.winner_participation_id into third_place
      from public.csf_matches m
      join public.csf_season_phases p on p.id = m.phase_id
      where p.season_id = p_season_id
        and m.stage = 'placement'
        and m.winner_participation_id is not null
        and m.status in ('validated', 'forfeit')
      order by p.ordinal desc
      limit 1;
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

commit;
