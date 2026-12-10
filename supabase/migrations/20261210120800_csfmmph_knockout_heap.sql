-- CSFMMPH — phases finales issues des groupes et disposition du tableau.
-- Les slots suivent une disposition en tas : finale = 1, demi-finales = 2-3,
-- quarts = 4-7, etc. Le vainqueur du slot s alimente le slot floor(s / 2).

begin;

create or replace function public.csf_advance_knockout(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_kind text;
  v_next_slot int;
  v_next_id uuid;
  v_winner uuid;
begin
  select * into v_match from public.csf_matches where id = p_match_id;
  if v_match.id is null or v_match.stage <> 'knockout' or v_match.bracket_slot is null then
    return;
  end if;
  select s.settings_snapshot ->> 'kind' into v_kind
  from public.csf_seasons s where s.id = v_match.season_id;
  if v_kind not in ('knockout_single', 'groups_knockout') then
    return;
  end if;
  if v_match.winner_participation_id is null then
    return;
  end if;

  v_winner := v_match.winner_participation_id;
  v_next_slot := floor(v_match.bracket_slot / 2.0)::int;
  if v_next_slot < 1 then
    return;
  end if;

  select id into v_next_id from public.csf_matches
  where season_id = v_match.season_id and stage = 'knockout' and bracket_slot = v_next_slot
  limit 1;
  if v_next_id is null then
    return;
  end if;

  if v_match.bracket_slot % 2 = 0 then
    update public.csf_matches set home_participation_id = v_winner where id = v_next_id;
  else
    update public.csf_matches set away_participation_id = v_winner where id = v_next_id;
  end if;
end;
$$;
revoke execute on function public.csf_advance_knockout(uuid) from public, anon, authenticated;

create or replace function public.csf_add_knockout_fixtures(p_season_id uuid, p_fixtures jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  v_status text;
  v_item jsonb;
  v_home uuid;
  v_away uuid;
  v_slot int;
  v_count int := 0;
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  select s.settings_snapshot ->> 'kind', s.status into v_kind, v_status
  from public.csf_seasons s where s.id = p_season_id for update;
  if v_kind is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_kind <> 'groups_knockout' then
    raise exception 'CSFMMPH: format sans phase finale.' using errcode = 'check_violation';
  end if;
  if v_status not in ('scheduled', 'running') then
    raise exception 'CSFMMPH: phase finale indisponible (statut %).', v_status using errcode = 'check_violation';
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
      (season_id, stage, round_label, matchday, group_name, bracket_slot, leg,
       home_participation_id, away_participation_id, created_by)
    values
      (p_season_id, 'knockout', nullif(v_item ->> 'round_label', ''), null, null,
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

commit;
