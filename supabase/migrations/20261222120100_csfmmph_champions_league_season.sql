-- CSFMMPH — Ligue des Champions : moteur de phase finale et bascule de la
-- saison en cours vers le format 24 équipes / 6 groupes de 4.
--
-- Le plan de la Ligue des Champions est un plan `custom` (groupes puis
-- éliminations). `csf_add_knockout_fixtures` acceptait uniquement
-- `kind = 'groups_knockout'` : il vérifie désormais la présence réelle d'une
-- phase finale et rattache le tableau à cette phase.

begin;

create or replace function public.csf_add_knockout_fixtures(p_season_id uuid, p_fixtures jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_phase_id uuid;
  v_item jsonb;
  v_home uuid;
  v_away uuid;
  v_slot int;
  v_count int := 0;
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  select s.status into v_status from public.csf_seasons s where s.id = p_season_id for update;
  if v_status is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('scheduled', 'running') then
    raise exception 'CSFMMPH: phase finale indisponible (statut %).', v_status using errcode = 'check_violation';
  end if;

  select p.id into v_phase_id
  from public.csf_season_phases p
  where p.season_id = p_season_id and p.phase_type = 'knockout'
  order by p.ordinal
  limit 1;
  if v_phase_id is null then
    raise exception 'CSFMMPH: format sans phase finale.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_matches where season_id = p_season_id and stage = 'knockout') then
    raise exception 'CSFMMPH: phase finale déjà générée.' using errcode = 'check_violation';
  end if;
  if p_fixtures is null or jsonb_typeof(p_fixtures) <> 'array' then
    raise exception 'CSFMMPH: tableau invalide.' using errcode = 'check_violation';
  end if;

  for v_item in select * from jsonb_array_elements(p_fixtures) loop
    v_home := nullif(v_item ->> 'home_participation_id', '')::uuid;
    v_away := nullif(v_item ->> 'away_participation_id', '')::uuid;
    v_slot := nullif(v_item ->> 'bracket_slot', '')::int;
    if v_slot is null or v_slot < 1 then
      raise exception 'CSFMMPH: slot de tableau invalide.' using errcode = 'check_violation';
    end if;
    if v_home is not null and not exists (
      select 1 from public.csf_participations where id = v_home and season_id = p_season_id
    ) then
      raise exception 'CSFMMPH: qualifié domicile hors saison.' using errcode = 'check_violation';
    end if;
    if v_away is not null and not exists (
      select 1 from public.csf_participations where id = v_away and season_id = p_season_id
    ) then
      raise exception 'CSFMMPH: qualifié extérieur hors saison.' using errcode = 'check_violation';
    end if;
    if v_home is not null and v_home = v_away then
      raise exception 'CSFMMPH: un player ne peut pas s''affronter.' using errcode = 'check_violation';
    end if;

    insert into public.csf_matches
      (season_id, phase_id, stage, round_label, matchday, group_name, bracket_slot, leg,
       home_participation_id, away_participation_id, created_by)
    values
      (p_season_id, v_phase_id, 'knockout', nullif(v_item ->> 'round_label', ''), null, null,
       v_slot, 1, v_home, v_away, (select auth.uid()));
    v_count := v_count + 1;
  end loop;

  if v_count < 1 then
    raise exception 'CSFMMPH: aucun match de phase finale.' using errcode = 'check_violation';
  end if;

  update public.csf_seasons
     set match_count = match_count + v_count,
         status = case when status = 'scheduled' then 'running' else status end
   where id = p_season_id;

  perform public.csf_log_audit('season.knockout', 'csf_seasons', p_season_id::text, null,
    jsonb_build_object('matches', v_count));

  return v_count;
end;
$$;
revoke all on function public.csf_add_knockout_fixtures(uuid, jsonb) from public, anon;
grant execute on function public.csf_add_knockout_fixtures(uuid, jsonb) to authenticated;

-- Bascule de la saison de Ligue des Champions en cours ----------------------
-- Uniquement les saisons encore en préparation et sans calendrier : une
-- saison lancée n'est jamais réécrite.

do $$
declare
  v_cl uuid;
  v_season record;
  v_plan jsonb := jsonb_build_object(
    'version', 2,
    'kind', 'custom',
    'legacy_kind', 'groups_knockout',
    'cycle_kind', 'groups_knockout',
    'points_win', 3, 'points_draw', 1, 'points_loss', 0, 'forfeit_score', 3,
    'tiebreakers', jsonb_build_array('points', 'h2h', 'h2h_diff', 'goal_diff', 'wins', 'goals_for', 'fewest_conceded'),
    'groups', 6, 'qualifiers_per_group', 2, 'best_thirds', 4, 'double_round', true,
    'phases', jsonb_build_array(
      jsonb_build_object(
        'code', 'groupes', 'name', 'Phase de groupes', 'type', 'group',
        'groups', 6, 'qualifiers_per_group', 2, 'best_thirds', 4,
        'double_round', true, 'auto_advance', true,
        'points_win', 3, 'points_draw', 1, 'points_loss', 0, 'forfeit_score', 3,
        'tiebreakers', jsonb_build_array('points', 'h2h', 'h2h_diff', 'goal_diff', 'wins', 'goals_for', 'fewest_conceded')
      ),
      jsonb_build_object(
        'code', 'phase_finale', 'name', 'Huitièmes de finale', 'type', 'knockout',
        'source', 'groupes', 'allow_byes', false, 'penalties', true,
        'third_place', false, 'seeding', 'cross_group'
      )
    )
  );
begin
  select c.id into v_cl
  from public.csf_championships c
  where c.name ~* 'champions'
  order by c.created_at
  limit 1;
  if v_cl is null then
    return;
  end if;

  for v_season in
    select s.id
    from public.csf_seasons s
    where s.championship_id = v_cl
      and s.status in ('draft', 'registration')
      and not exists (select 1 from public.csf_matches m where m.season_id = s.id)
  loop
    update public.csf_seasons
       set settings_snapshot = v_plan,
           phase_count = jsonb_array_length(v_plan -> 'phases')
     where id = v_season.id;

    update public.csf_season_registration_settings
       set max_participants = 24,
           team_selection_enabled = false
     where season_id = v_season.id;

    delete from public.csf_season_phases where season_id = v_season.id;

    insert into public.csf_season_phases
      (season_id, ordinal, code, name, phase_type, settings, auto_advance)
    select v_season.id,
           (ordinality)::int,
           phase ->> 'code',
           phase ->> 'name',
           phase ->> 'type',
           phase,
           coalesce((phase ->> 'auto_advance')::boolean, false)
    from jsonb_array_elements(v_plan -> 'phases') with ordinality as t(phase, ordinality);

    perform public.csf_log_audit('season.champions_format', 'csf_seasons', v_season.id::text, null,
      jsonb_build_object('groups', 6, 'qualifiers_per_group', 2, 'best_thirds', 4, 'capacity', 24));
  end loop;
end;
$$;

commit;
