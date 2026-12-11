-- CSFMMPH — cycle de saison global : une seule action renouvelle tous les
-- championnats principaux, avec la même capacité et les mêmes règles de
-- qualification directe / barrage vers la Ligue des Champions.
-- Migration additive : aucune table ni donnée existante n'est supprimée.

begin;

-- Plan de base des championnats principaux. Les cinq formats européens
-- partagent le même moteur aller-retour ; seule la capacité change.
create or replace function public.csf_cycle_plan(p_kind text)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'version', 2,
    'kind', case when p_kind = 'league_single' then 'league_single' else 'league_double' end,
    'legacy_kind', case when p_kind = 'league_single' then 'league_single' else 'league_double' end,
    'points_win', 3,
    'points_draw', 1,
    'points_loss', 0,
    'forfeit_score', 3,
    'tiebreakers', jsonb_build_array('points', 'h2h', 'goal_diff', 'goals_for', 'wins'),
    'phases', jsonb_build_array(
      jsonb_build_object(
        'code', 'league',
        'name', 'Championnat',
        'type', 'league',
        'double_round', p_kind <> 'league_single'
      )
    )
  );
$$;

create or replace function public.csf_create_cycle_v1(
  p_label text,
  p_capacity int,
  p_direct int,
  p_playoff int,
  p_copy_previous boolean default true,
  p_domestic_kind text default 'league_double'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_label text := btrim(coalesce(p_label, ''));
  v_champ record;
  v_season_id uuid;
  v_prev_season uuid;
  v_cl_id uuid;
  v_cl_season uuid;
  v_cl_capacity int;
  v_plan jsonb;
  v_phase jsonb;
  v_ordinal int;
  v_main_count int := 0;
  v_season_ids uuid[] := array[]::uuid[];
  v_total_qualifiers int;
  v_direct int := coalesce(p_direct, 0);
  v_playoff int := coalesce(p_playoff, 0);
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if v_label = '' then
    raise exception 'CSFMMPH: libellé de saison obligatoire.' using errcode = 'check_violation';
  end if;
  if p_capacity is null or p_capacity < 2 or p_capacity > 128 then
    raise exception 'CSFMMPH: capacité invalide (2 à 128 players).' using errcode = 'check_violation';
  end if;
  if v_direct < 0 or v_playoff < 0 or v_playoff > 2 then
    raise exception 'CSFMMPH: qualifications invalides.' using errcode = 'check_violation';
  end if;
  v_total_qualifiers := v_direct + v_playoff;
  if v_total_qualifiers < 1 then
    raise exception 'CSFMMPH: au moins une place de qualification est requise.' using errcode = 'check_violation';
  end if;
  if v_total_qualifiers >= p_capacity then
    raise exception 'CSFMMPH: les qualifiés doivent être moins nombreux que les participants.' using errcode = 'check_violation';
  end if;

  if exists (
    select 1
    from public.csf_seasons s
    join public.csf_championships c on c.id = s.championship_id
    where c.rules @> '{"is_main": true}'::jsonb
      and not (c.rules @> '{"is_champions_league": true}'::jsonb)
      and s.status in ('draft', 'registration', 'scheduled', 'running', 'ready_to_close')
  ) then
    raise exception 'CSFMMPH: une saison principale est déjà ouverte. Clôturez-la avant d’en créer une autre.'
      using errcode = 'check_violation';
  end if;

  select count(*) into v_main_count
  from public.csf_championships c
  where c.rules @> '{"is_main": true}'::jsonb
    and not (c.rules @> '{"is_champions_league": true}'::jsonb)
    and c.status <> 'archived';
  if v_main_count < 2 then
    raise exception 'CSFMMPH: configurez au moins deux championnats principaux.' using errcode = 'check_violation';
  end if;

  select c.id into v_cl_id
  from public.csf_championships c
  where c.rules @> '{"is_champions_league": true}'::jsonb
    and c.status <> 'archived'
  order by c.sort_order, c.name
  limit 1;
  if v_cl_id is null then
    raise exception 'CSFMMPH: désignez la Ligue des Champions avant de créer la saison.' using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from public.csf_seasons s
    where s.championship_id = v_cl_id and s.label = v_label
  ) then
    raise exception 'CSFMMPH: la saison % existe déjà.', v_label using errcode = 'unique_violation';
  end if;

  for v_champ in
    select c.*
    from public.csf_championships c
    where c.rules @> '{"is_main": true}'::jsonb
      and not (c.rules @> '{"is_champions_league": true}'::jsonb)
      and c.status <> 'archived'
    order by c.sort_order, c.name
  loop
    if exists (select 1 from public.csf_seasons s where s.championship_id = v_champ.id and s.label = v_label) then
      raise exception 'CSFMMPH: la saison % existe déjà pour %.', v_label, v_champ.name
        using errcode = 'unique_violation';
    end if;

    v_plan := public.csf_cycle_plan(coalesce(nullif(p_domestic_kind, ''), 'league_double'));
    perform public.csf_validate_format_plan(v_plan);

    insert into public.csf_seasons
      (championship_id, label, format_version_id, settings_snapshot, status,
       edition_no, phase_count, created_by)
    values
      (v_champ.id, v_label, null, v_plan, 'registration', v_label,
       jsonb_array_length(v_plan -> 'phases'), (select auth.uid()))
    returning id into v_season_id;

    insert into public.csf_season_registration_settings
      (season_id, min_participants, max_participants, waitlist_enabled,
       team_selection_enabled, allow_duplicate_clubs, auto_accept_applications,
       requires_approval, notes)
    values
      (v_season_id, 2, p_capacity, true, false, false, false, true,
       'Cycle ' || v_label || ' · ' || p_capacity || ' players')
    on conflict (season_id) do nothing;

    v_ordinal := 0;
    for v_phase in select value from jsonb_array_elements(v_plan -> 'phases') loop
      v_ordinal := v_ordinal + 1;
      insert into public.csf_season_phases
        (season_id, ordinal, code, name, phase_type, settings, auto_advance)
      values
        (v_season_id, v_ordinal, btrim(v_phase ->> 'code'),
         coalesce(nullif(btrim(v_phase ->> 'name'), ''), btrim(v_phase ->> 'code')),
         v_phase ->> 'type', v_phase,
         coalesce((v_phase ->> 'auto_advance')::boolean, false));
    end loop;

    if p_copy_previous then
      select s.id into v_prev_season
      from public.csf_seasons s
      where s.championship_id = v_champ.id
        and s.id <> v_season_id
      order by s.created_at desc
      limit 1;
      if v_prev_season is not null then
        insert into public.csf_participations
          (season_id, member_id, display_name, seed, status, created_by)
        select v_season_id, p.member_id, p.display_name, p.seed, 'active', (select auth.uid())
        from public.csf_participations p
        where p.season_id = v_prev_season and p.status = 'active'
        on conflict (season_id, member_id) do nothing;
      end if;
    end if;

    update public.csf_seasons
       set participant_count = (
         select count(*) from public.csf_participations
         where season_id = v_season_id and status = 'active'
       )
     where id = v_season_id;

    if v_direct > 0 then
      insert into public.csf_championship_qualification_rules
        (source_championship_id, position_from, position_to, qualification_type,
         target_championship_id, target_phase_code, priority, active, notes, created_by)
      values
        (v_champ.id, 1, v_direct, 'direct', v_cl_id, null, 10, true,
         'Cycle ' || v_label, (select auth.uid()))
      on conflict (source_championship_id, position_from, position_to, qualification_type, target_championship_id)
      do update set target_phase_code = excluded.target_phase_code,
                    priority = excluded.priority,
                    active = true,
                    notes = excluded.notes;
    end if;

    if v_playoff > 0 then
      insert into public.csf_championship_qualification_rules
        (source_championship_id, position_from, position_to, qualification_type,
         target_championship_id, target_phase_code, priority, active, notes, created_by)
      values
        (v_champ.id, v_direct + 1, v_direct + v_playoff,
         'playoff', v_cl_id, 'league', 20, true,
         'Cycle ' || v_label, (select auth.uid()))
      on conflict (source_championship_id, position_from, position_to, qualification_type, target_championship_id)
      do update set target_phase_code = excluded.target_phase_code,
                    priority = excluded.priority,
                    active = true,
                    notes = excluded.notes;
    end if;

    v_season_ids := array_append(v_season_ids, v_season_id);
  end loop;

  v_cl_capacity := greatest(v_main_count * v_total_qualifiers, 2);
  v_plan := public.csf_cycle_plan('league_single');
  perform public.csf_validate_format_plan(v_plan);

  insert into public.csf_seasons
    (championship_id, label, format_version_id, settings_snapshot, status,
     edition_no, phase_count, created_by)
  values
    (v_cl_id, v_label, null, v_plan, 'registration', v_label,
     jsonb_array_length(v_plan -> 'phases'), (select auth.uid()))
  returning id into v_cl_season;

  insert into public.csf_season_registration_settings
    (season_id, min_participants, max_participants, waitlist_enabled,
     team_selection_enabled, allow_duplicate_clubs, auto_accept_applications,
     requires_approval, notes)
  values
    (v_cl_season, 2, v_cl_capacity, true, false, false, false, true,
     'Cycle ' || v_label || ' · qualifications')
  on conflict (season_id) do nothing;

  v_ordinal := 0;
  for v_phase in select value from jsonb_array_elements(v_plan -> 'phases') loop
    v_ordinal := v_ordinal + 1;
    insert into public.csf_season_phases
      (season_id, ordinal, code, name, phase_type, settings, auto_advance)
    values
      (v_cl_season, v_ordinal, btrim(v_phase ->> 'code'),
       coalesce(nullif(btrim(v_phase ->> 'name'), ''), btrim(v_phase ->> 'code')),
       v_phase ->> 'type', v_phase,
       coalesce((v_phase ->> 'auto_advance')::boolean, false));
  end loop;

  update public.csf_seasons
     set participant_count = (
       select count(*) from public.csf_participations
       where season_id = v_cl_season and status = 'active'
     )
   where id = v_cl_season;

  perform public.csf_log_audit('cycle.create', 'csf_seasons', v_cl_season::text, null,
    jsonb_build_object('label', v_label, 'capacity', p_capacity,
                       'direct', v_direct, 'playoff', v_playoff,
                       'main_seasons', to_jsonb(v_season_ids), 'cl_season', v_cl_season));

  return jsonb_build_object(
    'label', v_label,
    'main_seasons', to_jsonb(v_season_ids),
    'cl_season', v_cl_season,
    'capacity', p_capacity,
    'direct', v_direct,
    'playoff', v_playoff
  );
end;
$$;
grant execute on function public.csf_create_cycle_v1(text, int, int, int, boolean, text) to authenticated;

create or replace function public.csf_close_cycle_v1(p_label text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_label text := btrim(coalesce(p_label, ''));
  v_season record;
  v_pending int;
  v_closed int := 0;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if v_label = '' then
    raise exception 'CSFMMPH: libellé de saison obligatoire.' using errcode = 'check_violation';
  end if;

  for v_season in
    select s.*, c.name as championship_name
    from public.csf_seasons s
    join public.csf_championships c on c.id = s.championship_id
    where s.edition_no = v_label
      and c.rules @> '{"is_main": true}'::jsonb
      and not (c.rules @> '{"is_champions_league": true}'::jsonb)
    order by c.sort_order, c.name
  loop
    if v_season.status = 'archived' then
      continue;
    end if;
    if v_season.match_count = 0 then
      raise exception 'CSFMMPH: le calendrier de % n’est pas généré.', v_season.championship_name
        using errcode = 'check_violation';
    end if;
    select count(*) into v_pending
    from public.csf_matches m
    where m.season_id = v_season.id
      and m.status not in ('validated', 'forfeit', 'cancelled');
    if v_pending > 0 then
      raise exception 'CSFMMPH: % match(s) encore ouverts dans %.',
        v_pending, v_season.championship_name using errcode = 'check_violation';
    end if;
    perform public.csf_close_season_v2(v_season.id);
    v_closed := v_closed + 1;
  end loop;

  if v_closed = 0 and not exists (
    select 1 from public.csf_seasons s
    where s.edition_no = v_label
  ) then
    raise exception 'CSFMMPH: aucune saison % trouvée.', v_label using errcode = 'no_data_found';
  end if;

  perform public.csf_log_audit('cycle.close', 'csf_seasons', v_label, null,
    jsonb_build_object('closed', v_closed));
  return jsonb_build_object('label', v_label, 'closed', v_closed);
end;
$$;
grant execute on function public.csf_close_cycle_v1(text) to authenticated;

create or replace function public.csf_set_championship_cycle_roles(
  p_main_ids uuid[],
  p_cl_id uuid
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if p_cl_id is not null and p_cl_id = any(coalesce(p_main_ids, array[]::uuid[])) then
    raise exception 'CSFMMPH: la Ligue des Champions ne peut pas être un championnat principal.'
      using errcode = 'check_violation';
  end if;
  if p_cl_id is not null and not exists (select 1 from public.csf_championships where id = p_cl_id) then
    raise exception 'CSFMMPH: Ligue des Champions introuvable.' using errcode = 'no_data_found';
  end if;

  update public.csf_championships c
     set rules = coalesce(c.rules, '{}'::jsonb) || jsonb_build_object(
       'is_main', c.id = any(coalesce(p_main_ids, array[]::uuid[])),
       'is_champions_league', c.id = p_cl_id
     );

  perform public.csf_log_audit('cycle.roles', 'csf_championships', coalesce(p_cl_id::text, 'none'), null,
    jsonb_build_object('main_ids', p_main_ids, 'champions_league', p_cl_id));
end;
$$;
grant execute on function public.csf_set_championship_cycle_roles(uuid[], uuid) to authenticated;

-- La cible de qualification privilégie désormais la saison du même cycle.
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
    order by (s.edition_no is not distinct from v_season.edition_no) desc,
             s.start_date desc nulls last,
             s.created_at desc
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
