-- CSFMMPH — clôture automatique : les phases terminées se valident seules.
--
-- `csf_auto_close_if_complete` refusait la clôture tant qu'une phase non-ligue
-- restait `running`, mais aucune RPC ne marquait les phases terminées hors
-- clôture manuelle. Les compétitions spéciales (aucune intervention attendue)
-- ne pouvaient donc jamais se fermer seules : on valide désormais une phase dès
-- que tous ses matchs sont validés, avant le test de complétude.

begin;

create or replace function public.csf_auto_close_if_complete(p_season_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_pending int;
  v_participants int;
  v_matches int;
  v_open_phases int;
begin
  select * into v_season from public.csf_seasons where id = p_season_id;
  if v_season.id is null or v_season.closed_at is not null then
    return false;
  end if;
  if v_season.status not in ('scheduled', 'running', 'ready_to_close') then
    return false;
  end if;
  select count(*) into v_matches from public.csf_matches where season_id = p_season_id;
  if v_matches = 0 then
    return false;
  end if;
  select count(*) into v_pending from public.csf_matches
   where season_id = p_season_id and status not in ('validated', 'forfeit', 'cancelled');
  if v_pending > 0 then
    return false;
  end if;
  select count(*) into v_participants from public.csf_participations
   where season_id = p_season_id and status = 'active';
  if v_participants < 2 then
    return false;
  end if;

  -- Une phase dont tous les matchs sont terminés est complète.
  update public.csf_season_phases ph
     set status = 'complete', completed_at = coalesce(ph.completed_at, now())
   where ph.season_id = p_season_id
     and ph.status <> 'complete'
     and exists (select 1 from public.csf_matches m where m.phase_id = ph.id)
     and not exists (
       select 1 from public.csf_matches m
       where m.phase_id = ph.id and m.status not in ('validated', 'forfeit', 'cancelled')
     );

  -- Une phase déclarée mais jamais générée (aucun match de son étape) attend
  -- encore : on ne clôture pas. Les tableaux générés par `csf_add_knockout_fixtures`
  -- ne portent pas de `phase_id` : c'est le match validé qui fait foi.
  select count(*) into v_open_phases from public.csf_season_phases ph
   where ph.season_id = p_season_id
     and ph.phase_type <> 'league'
     and ph.status <> 'complete'
     and not exists (
       select 1 from public.csf_matches m
       where m.season_id = p_season_id
         and m.stage = case ph.phase_type when 'playoff' then 'knockout' else ph.phase_type end
     );
  if v_open_phases > 0 then
    return false;
  end if;
  if not public.csf_is_principal() then
    perform public.csf_refresh_closure_readiness(p_season_id);
    return false;
  end if;

  perform public.csf_close_season_v2(p_season_id);
  return true;
end;
$$;
revoke execute on function public.csf_auto_close_if_complete(uuid) from public, anon;
grant execute on function public.csf_auto_close_if_complete(uuid) to authenticated;

commit;
