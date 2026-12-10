
begin;

-- Préparation des phases -----------------------------------------------------

create or replace function public.csf_set_phase_groups(p_phase_id uuid, p_groups jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_phase public.csf_season_phases;
  v_group jsonb;
  v_ordinal int := 0;
  v_count int := 0;
begin
  select * into v_phase from public.csf_season_phases where id = p_phase_id for update;
  if v_phase.id is null then
    raise exception 'CSFMMPH: phase introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_phase.season_id);
  if v_phase.status not in ('pending', 'ready') then
    raise exception 'CSFMMPH: phase déjà lancée.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_matches where phase_id = p_phase_id) then
    raise exception 'CSFMMPH: des matchs existent déjà pour cette phase.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_phase_entries where phase_id = p_phase_id) then
    raise exception 'CSFMMPH: retirez les entrées avant de redéfinir les groupes.' using errcode = 'check_violation';
  end if;
  if p_groups is null or jsonb_typeof(p_groups) <> 'array' then
    raise exception 'CSFMMPH: groupes invalides.' using errcode = 'check_violation';
  end if;

  delete from public.csf_phase_groups where phase_id = p_phase_id;
  for v_group in select value from jsonb_array_elements(p_groups) loop
    v_ordinal := v_ordinal + 1;
    insert into public.csf_phase_groups (phase_id, code, name, ordinal, settings)
    values (p_phase_id,
            btrim(v_group ->> 'code'),
            coalesce(nullif(btrim(v_group ->> 'name'), ''), btrim(v_group ->> 'code')),
            v_ordinal, coalesce(v_group -> 'settings', '{}'::jsonb));
    v_count := v_count + 1;
  end loop;
  perform public.csf_log_audit('phase.groups', 'csf_season_phases', p_phase_id::text, null,
    jsonb_build_object('groups', v_count));
  return v_count;
end;
$$;
grant execute on function public.csf_set_phase_groups(uuid, jsonb) to authenticated;

create or replace function public.csf_set_phase_entries(p_phase_id uuid, p_entries jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_phase public.csf_season_phases;
  v_entry jsonb;
  v_participation uuid;
  v_group_id uuid;
  v_group_code text;
  v_count int := 0;
begin
  select * into v_phase from public.csf_season_phases where id = p_phase_id for update;
  if v_phase.id is null then
    raise exception 'CSFMMPH: phase introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_phase.season_id);
  if v_phase.status not in ('pending', 'ready') then
    raise exception 'CSFMMPH: phase déjà lancée.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_matches where phase_id = p_phase_id) then
    raise exception 'CSFMMPH: retirez le calendrier avant de modifier les entrées.' using errcode = 'check_violation';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception 'CSFMMPH: entrées invalides.' using errcode = 'check_violation';
  end if;

  delete from public.csf_phase_entries where phase_id = p_phase_id;
  for v_entry in select value from jsonb_array_elements(p_entries) loop
    v_participation := nullif(v_entry ->> 'participation_id', '')::uuid;
    v_group_code := nullif(btrim(coalesce(v_entry ->> 'group_code', '')), '');
    if v_participation is null or not exists (
      select 1 from public.csf_participations where id = v_participation and season_id = v_phase.season_id
    ) then
      raise exception 'CSFMMPH: participation hors saison.' using errcode = 'check_violation';
    end if;
    v_group_id := null;
    if v_group_code is not null then
      select id into v_group_id from public.csf_phase_groups
      where phase_id = p_phase_id and code = v_group_code;
      if v_group_id is null then
        raise exception 'CSFMMPH: groupe % introuvable.', v_group_code using errcode = 'no_data_found';
      end if;
    end if;
    insert into public.csf_phase_entries
      (phase_id, participation_id, group_id, seed, entry_type, source_phase_id, source_position, status)
    values
      (p_phase_id, v_participation, v_group_id,
       nullif(v_entry ->> 'seed', '')::int,
       coalesce(nullif(v_entry ->> 'entry_type', ''), 'direct'),
       nullif(v_entry ->> 'source_phase_id', '')::uuid,
       nullif(v_entry ->> 'source_position', '')::int,
       coalesce(nullif(v_entry ->> 'status', ''), 'active'));
    v_count := v_count + 1;
  end loop;
  update public.csf_season_phases set status = 'pending' where id = p_phase_id;
  perform public.csf_log_audit('phase.entries', 'csf_season_phases', p_phase_id::text, null,
    jsonb_build_object('entries', v_count));
  return v_count;
end;
$$;
grant execute on function public.csf_set_phase_entries(uuid, jsonb) to authenticated;

-- Génération du calendrier d'une phase ---------------------------------------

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

    v_stage := case v_phase.phase_type
      when 'league' then 'league'
      when 'group' then 'group'
      when 'knockout' then 'knockout'
      when 'playoff' then 'playoff'
      when 'placement' then 'placement'
      else 'league' end;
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
        (p_phase_id, coalesce(v_round, 1), coalesce(v_slot, v_count + 1), v_home, v_away, v_phase.settings)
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

-- Programmation et responsable de match --------------------------------------

create or replace function public.csf_set_match_schedule(
  p_match_id uuid, p_scheduled_at timestamptz default null, p_managed_by uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
begin
  select * into v_match from public.csf_matches where id = p_match_id for update;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_match.season_id);
  if p_managed_by is not null and not exists (
    select 1 from public.csf_members where id = p_managed_by and status = 'active'
  ) then
    raise exception 'CSFMMPH: ADM responsable introuvable.' using errcode = 'no_data_found';
  end if;
  update public.csf_matches
     set scheduled_at = coalesce(p_scheduled_at, scheduled_at),
         managed_by = coalesce(p_managed_by, managed_by)
   where id = p_match_id;
  perform public.csf_log_audit('match.schedule', 'csf_matches', p_match_id::text,
    null, jsonb_build_object('scheduled_at', p_scheduled_at, 'managed_by', p_managed_by));
end;
$$;
grant execute on function public.csf_set_match_schedule(uuid, timestamptz, uuid) to authenticated;

commit;
