-- CSFMMPH — placement des qualifications directes et barrages.

begin;

create or replace function public.csf_place_qualification_internal(
  p_qualification_id uuid, p_target_season_id uuid
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_q public.csf_qualifications;
  v_season public.csf_seasons;
  v_settings public.csf_season_registration_settings;
  v_capacity record;
  v_participation uuid;
  v_phase_id uuid;
  v_phase_code text;
begin
  select * into v_q from public.csf_qualifications where id = p_qualification_id for update;
  if v_q.id is null then
    raise exception 'CSFMMPH: qualification introuvable.' using errcode = 'no_data_found';
  end if;
  if v_q.status = 'placed' then
    return 'placed';
  end if;
  select * into v_season from public.csf_seasons where id = p_target_season_id;
  if v_season.id is null or v_season.championship_id <> v_q.target_championship_id then
    raise exception 'CSFMMPH: saison cible incompatible.' using errcode = 'check_violation';
  end if;
  if v_season.status <> 'registration' then
    update public.csf_qualifications
       set target_season_id = p_target_season_id, status = 'pending'
     where id = p_qualification_id;
    return 'pending';
  end if;
  select * into v_settings from public.csf_season_registration_settings where season_id = v_season.id;

  select p.id into v_participation from public.csf_participations p
  where p.season_id = v_season.id and p.member_id = v_q.member_id and p.status = 'active'
  limit 1;
  if v_participation is not null then
    update public.csf_qualifications
       set target_season_id = v_season.id, status = 'placed', placed_at = now()
     where id = p_qualification_id;
    return 'placed';
  end if;

  select * into v_capacity from public.csf_season_capacity(v_season.id);
  if v_capacity.maximum is not null and v_capacity.used >= v_capacity.maximum then
    update public.csf_qualifications
       set target_season_id = v_season.id, status = 'waitlisted'
     where id = p_qualification_id;
    return 'waitlisted';
  end if;

  insert into public.csf_participations
    (season_id, member_id, entry_source, created_by)
  values (v_season.id, v_q.member_id,
          case when v_q.qualification_type = 'playoff' then 'qualification_playoff'
               else 'qualification_direct' end,
          (select auth.uid()))
  on conflict (season_id, member_id) do nothing
  returning id into v_participation;
  if v_participation is null then
    select id into v_participation from public.csf_participations
    where season_id = v_season.id and member_id = v_q.member_id;
  end if;

  if v_q.qualification_type = 'playoff' then
    v_phase_code := nullif(btrim(coalesce(v_q.rule_snapshot ->> 'target_phase_code', '')), '');
    select p.id into v_phase_id from public.csf_season_phases p
    where p.season_id = v_season.id
      and (p.code = v_phase_code or (v_phase_code is null and p.phase_type = 'playoff'))
    order by p.ordinal limit 1;
    if v_phase_id is null then
      update public.csf_qualifications
         set target_season_id = v_season.id, status = 'pending'
       where id = p_qualification_id;
      return 'pending';
    end if;
    insert into public.csf_phase_entries
      (phase_id, participation_id, entry_type, source_position, status)
    values (v_phase_id, v_participation, 'playoff', v_q.final_position, 'active')
    on conflict (phase_id, participation_id) do nothing;
  end if;

  update public.csf_qualifications
     set target_season_id = v_season.id, target_phase_id = v_phase_id,
         status = 'placed', placed_at = now(), decided_by = (select auth.uid())
   where id = p_qualification_id;
  update public.csf_seasons
     set participant_count = (select count(*) from public.csf_participations
                              where season_id = v_season.id and status = 'active')
   where id = v_season.id;
  perform public.csf_notify(v_q.member_id, 'qualification', 'Qualification confirmée',
    'Vous êtes inscrit dans ' || v_season.label || '.', '/csfmmph/seasons/' || v_season.id::text);
  perform public.csf_log_audit('qualification.place', 'csf_qualifications', p_qualification_id::text,
    null, jsonb_build_object('season_id', v_season.id, 'participation_id', v_participation,
                             'phase_id', v_phase_id));
  return 'placed';
end;
$$;
revoke all on function public.csf_place_qualification_internal(uuid, uuid) from public, anon, authenticated;

create or replace function public.csf_place_pending_qualifications(p_target_season_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_q record;
  v_done int := 0;
begin
  perform public.csf_assert_season_manager(p_target_season_id);
  for v_q in
    select q.id from public.csf_qualifications q
    join public.csf_seasons s on s.id = p_target_season_id
    where q.target_championship_id = s.championship_id
      and q.status in ('pending', 'waitlisted')
      and (q.target_season_id is null or q.target_season_id = p_target_season_id)
    order by q.created_at
  loop
    if public.csf_place_qualification_internal(v_q.id, p_target_season_id) = 'placed' then
      v_done := v_done + 1;
    end if;
  end loop;
  return v_done;
end;
$$;
grant execute on function public.csf_place_pending_qualifications(uuid) to authenticated;

commit;
