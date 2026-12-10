-- CSFMMPH — match de classement (3e place) dans une phase éliminatoire.

begin;

create or replace function public.csf_generate_phase_fixtures(p_phase_id uuid, p_fixtures jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_phase public.csf_season_phases;
  v_item jsonb;
  v_home uuid;
  v_away uuid;
  v_group_id uuid;
  v_group_code text;
  v_tie_id uuid;
  v_tie_key text;
  v_stage text;
  v_round int;
  v_slot int;
  v_leg int;
  v_count int := 0;
  v_has_result boolean;
begin
  select * into v_phase from public.csf_season_phases where id = p_phase_id for update;
  if v_phase.id is null then
    raise exception 'CSFMMPH: phase introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_phase.season_id);
  if p_fixtures is null or jsonb_typeof(p_fixtures) <> 'array' then
    raise exception 'CSFMMPH: calendrier invalide.' using errcode = 'check_violation';
  end if;

  select exists (
    select 1 from public.csf_matches m
    join public.csf_match_results r on r.match_id = m.id
    where m.phase_id = p_phase_id
  ) into v_has_result;
  if v_has_result then
    raise exception 'CSFMMPH: des résultats existent déjà pour cette phase.' using errcode = 'check_violation';
  end if;
  delete from public.csf_matches where phase_id = p_phase_id;
  delete from public.csf_ties where phase_id = p_phase_id and not exists (
    select 1 from public.csf_matches m where m.tie_id = csf_ties.id
  );

  for v_item in select value from jsonb_array_elements(p_fixtures) loop
    v_home := nullif(v_item ->> 'home_participation_id', '')::uuid;
    v_away := nullif(v_item ->> 'away_participation_id', '')::uuid;
    v_group_code := nullif(btrim(coalesce(v_item ->> 'group_code', v_item ->> 'group_name', '')), '');
    v_group_id := null;
    if v_group_code is not null then
      select id into v_group_id from public.csf_phase_groups
      where phase_id = p_phase_id and code = v_group_code;
      if v_group_id is null then
        raise exception 'CSFMMPH: groupe % introuvable.', v_group_code using errcode = 'no_data_found';
      end if;
    end if;
    if v_home is not null and not exists (
      select 1 from public.csf_participations where id = v_home and season_id = v_phase.season_id
    ) then
      raise exception 'CSFMMPH: participant domicile hors saison.' using errcode = 'check_violation';
    end if;
    if v_away is not null and not exists (
      select 1 from public.csf_participations where id = v_away and season_id = v_phase.season_id
    ) then
      raise exception 'CSFMMPH: participant extérieur hors saison.' using errcode = 'check_violation';
    end if;
    if v_home is not null and v_home = v_away then
      raise exception 'CSFMMPH: un player ne peut pas s''affronter.' using errcode = 'check_violation';
    end if;

    v_stage := coalesce(nullif(btrim(coalesce(v_item ->> 'stage', '')), ''), case v_phase.phase_type
      when 'league' then 'league'
      when 'group' then 'group'
      when 'knockout' then 'knockout'
      when 'playoff' then 'playoff'
      when 'placement' then 'placement'
      else 'league' end);
    if v_stage not in ('league', 'group', 'knockout', 'playoff', 'placement') then
      raise exception 'CSFMMPH: type de match invalide (%).', v_stage using errcode = 'check_violation';
    end if;
    v_round := nullif(v_item ->> 'round_no', '')::int;
    v_slot := nullif(v_item ->> 'bracket_slot', '')::int;
    v_leg := coalesce(nullif(v_item ->> 'leg', '')::int, 1);
    v_tie_key := nullif(btrim(coalesce(v_item ->> 'tie_key', '')), '');

    if v_stage in ('knockout', 'playoff', 'placement') then
      if v_tie_key is null then
        v_tie_key := 'R' || coalesce(v_round, 1)::text || '-S' || coalesce(v_slot, v_count + 1)::text;
      end if;
      insert into public.csf_ties
        (phase_id, round_no, bracket_slot, home_participation_id, away_participation_id, settings)
      values
        (p_phase_id, coalesce(v_round, 1), coalesce(v_slot, v_count + 1), v_home, v_away,
         v_phase.settings || jsonb_build_object('placement', v_stage = 'placement'))
      on conflict (phase_id, round_no, bracket_slot) do nothing;
      select id into v_tie_id from public.csf_ties
      where phase_id = p_phase_id
        and round_no = coalesce(v_round, 1)
        and bracket_slot = coalesce(v_slot, v_count + 1);
      if v_tie_id is null then
        raise exception 'CSFMMPH: confrontation introuvable.' using errcode = 'no_data_found';
      end if;
    end if;

    insert into public.csf_matches
      (season_id, phase_id, group_id, tie_id, stage, round_label, round_no, matchday,
       group_name, bracket_slot, leg, home_participation_id, away_participation_id,
       scheduled_at, status, created_by)
    values
      (v_phase.season_id, p_phase_id, v_group_id, v_tie_id, v_stage,
       nullif(v_item ->> 'round_label', ''), v_round,
       nullif(v_item ->> 'matchday', '')::int,
       nullif(v_item ->> 'group_name', ''), v_slot, v_leg,
       v_home, v_away, nullif(v_item ->> 'scheduled_at', '')::timestamptz,
       'scheduled', (select auth.uid()));
    v_count := v_count + 1;
  end loop;

  if v_count < 1 then
    raise exception 'CSFMMPH: aucun match généré.' using errcode = 'check_violation';
  end if;

  update public.csf_season_phases
     set status = 'running', ready_at = coalesce(ready_at, now())
   where id = p_phase_id;
  update public.csf_seasons
     set match_count = (select count(*) from public.csf_matches where season_id = v_phase.season_id),
         phase_count = (select count(*) from public.csf_season_phases where season_id = v_phase.season_id),
         status = case when status in ('draft', 'registration') then 'scheduled' else status end
   where id = v_phase.season_id;

  perform public.csf_log_audit('phase.fixtures', 'csf_season_phases', p_phase_id::text, null,
    jsonb_build_object('matches', v_count));
  return v_count;
end;
$$;
grant execute on function public.csf_generate_phase_fixtures(uuid, jsonb) to authenticated;

commit;
