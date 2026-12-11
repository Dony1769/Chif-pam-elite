-- CSFMMPH — qualification : récupérer member_id via la participation.
begin;

create or replace function public.csf_apply_qualifications(p_source_season_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_rule record;
  v_target uuid;
  v_row record;
  v_q uuid;
  v_count int := 0;
begin
  select * into v_season from public.csf_seasons where id = p_source_season_id;
  if v_season.id is null then
    raise exception 'CSFMMPH: saison source introuvable.' using errcode = 'no_data_found';
  end if;

  for v_rule in
    select * from public.csf_championship_qualification_rules
    where source_championship_id = v_season.championship_id and active
    order by priority, position_from
  loop
    select s.id into v_target
    from public.csf_seasons s
    join public.csf_season_registration_settings rs on rs.season_id = s.id
    where s.championship_id = v_rule.target_championship_id
      and s.status = 'registration'
      and (rs.registration_opens_at is null or rs.registration_opens_at <= now())
      and (rs.registration_closes_at is null or rs.registration_closes_at >= now())
    order by s.start_date desc nulls last, s.created_at desc
    limit 1;

    for v_row in
      select fr.*, p.member_id
      from public.csf_season_final_ranking fr
      join public.csf_participations p on p.id = fr.participation_id
      where fr.season_id = p_source_season_id
        and fr."position" between v_rule.position_from and v_rule.position_to
      order by fr."position"
    loop
      insert into public.csf_qualifications
        (member_id, source_participation_id, source_season_id, source_championship_id,
         final_position, rule_id, rule_snapshot, qualification_type,
         target_championship_id, target_season_id, status)
      values
        (v_row.member_id, v_row.participation_id, p_source_season_id,
         v_season.championship_id, v_row."position", v_rule.id,
         jsonb_build_object('position_from', v_rule.position_from,
                            'position_to', v_rule.position_to,
                            'target_phase_code', v_rule.target_phase_code,
                            'priority', v_rule.priority),
         v_rule.qualification_type, v_rule.target_championship_id, v_target, 'pending')
      on conflict (source_participation_id, target_championship_id, qualification_type)
      do nothing
      returning id into v_q;

      if v_q is not null then
        v_count := v_count + 1;
        if v_target is not null then
          perform public.csf_place_qualification_internal(v_q, v_target);
        end if;
      end if;
      v_q := null;
    end loop;
  end loop;

  perform public.csf_log_audit('qualification.apply', 'csf_seasons', p_source_season_id::text,
    null, jsonb_build_object('qualifications', v_count));
  return v_count;
end;
$$;

revoke all on function public.csf_apply_qualifications(uuid) from public, anon, authenticated;

commit;
