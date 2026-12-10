-- CSFMMPH — saisons multi-phases et paramètres d'inscription.

begin;

create or replace function public.csf_create_season_v2(
  p_championship_id uuid, p_label text, p_format_version_id uuid,
  p_start_date date default null, p_end_date date default null,
  p_edition_no text default null, p_plan jsonb default null,
  p_registration jsonb default '{}'::jsonb
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_settings jsonb;
  v_kind text;
  v_plan jsonb;
  v_phase jsonb;
  v_phase_id uuid;
  v_ordinal int := 0;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_label), '') = '' then
    raise exception 'CSFMMPH: libellé de saison obligatoire.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.csf_championships c where c.id = p_championship_id) then
    raise exception 'CSFMMPH: championnat introuvable.' using errcode = 'no_data_found';
  end if;

  select fv.settings, f.kind into v_settings, v_kind
  from public.csf_format_versions fv
  join public.csf_championship_formats f on f.id = fv.format_id
  where fv.id = p_format_version_id;
  if v_settings is null then
    raise exception 'CSFMMPH: version de format introuvable.' using errcode = 'no_data_found';
  end if;

  v_plan := coalesce(p_plan, v_settings);
  if jsonb_typeof(v_plan -> 'phases') <> 'array' then
    raise exception 'CSFMMPH: plan de phases absent.' using errcode = 'check_violation';
  end if;
  perform public.csf_validate_format_plan(v_plan);

  insert into public.csf_seasons
    (championship_id, label, format_version_id, settings_snapshot, start_date, end_date,
     edition_no, phase_count, created_by)
  values
    (p_championship_id, btrim(p_label), p_format_version_id,
     v_plan || jsonb_build_object('kind', 'custom', 'legacy_kind', v_kind),
     p_start_date, p_end_date, nullif(btrim(coalesce(p_edition_no, '')), ''),
     jsonb_array_length(v_plan -> 'phases'), (select auth.uid()))
  returning id into v_id;

  insert into public.csf_season_registration_settings
    (season_id, min_participants, max_participants, registration_opens_at,
     registration_closes_at, waitlist_enabled, team_selection_enabled,
     allow_duplicate_clubs, auto_accept_applications, requires_approval, notes)
  values
    (v_id,
     greatest(coalesce((p_registration ->> 'min_participants')::int, 2), 2),
     nullif((p_registration ->> 'max_participants')::int, 0),
     nullif(p_registration ->> 'registration_opens_at', '')::timestamptz,
     nullif(p_registration ->> 'registration_closes_at', '')::timestamptz,
     coalesce((p_registration ->> 'waitlist_enabled')::boolean, true),
     coalesce((p_registration ->> 'team_selection_enabled')::boolean, false),
     coalesce((p_registration ->> 'allow_duplicate_clubs')::boolean, false),
     coalesce((p_registration ->> 'auto_accept_applications')::boolean, false),
     coalesce((p_registration ->> 'requires_approval')::boolean, true),
     nullif(btrim(coalesce(p_registration ->> 'notes', '')), ''))
  on conflict (season_id) do nothing;

  for v_phase in select value from jsonb_array_elements(v_plan -> 'phases') loop
    v_ordinal := v_ordinal + 1;
    insert into public.csf_season_phases
      (season_id, ordinal, code, name, phase_type, settings, auto_advance)
    values
      (v_id, v_ordinal,
       btrim(v_phase ->> 'code'),
       coalesce(nullif(btrim(v_phase ->> 'name'), ''), btrim(v_phase ->> 'code')),
       v_phase ->> 'type',
       v_phase,
       coalesce((v_phase ->> 'auto_advance')::boolean, false))
    returning id into v_phase_id;
  end loop;

  update public.csf_season_phases p
     set source_phase_id = src.id
    from public.csf_season_phases src
   where p.season_id = v_id
     and p.settings ->> 'source' is not null
     and src.season_id = v_id
     and src.code = p.settings ->> 'source';

  perform public.csf_log_audit('season.create_v2', 'csf_seasons', v_id::text, null,
    jsonb_build_object('championship_id', p_championship_id, 'label', p_label,
                       'format_version_id', p_format_version_id, 'phases', v_ordinal));
  return v_id;
end;
$$;
grant execute on function public.csf_create_season_v2(uuid, text, uuid, date, date, text, jsonb, jsonb) to authenticated;

create or replace function public.csf_update_season_registration(p_season_id uuid, p_settings jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_used int;
begin
  v_season := public.csf_assert_season_manager(p_season_id);
  if v_season.status not in ('draft', 'registration') then
    raise exception 'CSFMMPH: inscriptions verrouillées (statut %).', v_season.status using errcode = 'check_violation';
  end if;
  select count(*) into v_used from public.csf_participations
  where season_id = p_season_id and status = 'active';
  if (p_settings ->> 'max_participants') is not null
     and (p_settings ->> 'max_participants')::int > 0
     and (p_settings ->> 'max_participants')::int < v_used then
    raise exception 'CSFMMPH: le maximum est inférieur au nombre de participants actuels.' using errcode = 'check_violation';
  end if;

  insert into public.csf_season_registration_settings
    (season_id, min_participants, max_participants, registration_opens_at,
     registration_closes_at, waitlist_enabled, team_selection_enabled,
     allow_duplicate_clubs, auto_accept_applications, requires_approval, notes)
  values
    (p_season_id,
     greatest(coalesce((p_settings ->> 'min_participants')::int, 2), 2),
     nullif((p_settings ->> 'max_participants')::int, 0),
     nullif(p_settings ->> 'registration_opens_at', '')::timestamptz,
     nullif(p_settings ->> 'registration_closes_at', '')::timestamptz,
     coalesce((p_settings ->> 'waitlist_enabled')::boolean, true),
     coalesce((p_settings ->> 'team_selection_enabled')::boolean, false),
     coalesce((p_settings ->> 'allow_duplicate_clubs')::boolean, false),
     coalesce((p_settings ->> 'auto_accept_applications')::boolean, false),
     coalesce((p_settings ->> 'requires_approval')::boolean, true),
     nullif(btrim(coalesce(p_settings ->> 'notes', '')), ''))
  on conflict (season_id) do update set
    min_participants = excluded.min_participants,
    max_participants = excluded.max_participants,
    registration_opens_at = excluded.registration_opens_at,
    registration_closes_at = excluded.registration_closes_at,
    waitlist_enabled = excluded.waitlist_enabled,
    team_selection_enabled = excluded.team_selection_enabled,
    allow_duplicate_clubs = excluded.allow_duplicate_clubs,
    auto_accept_applications = excluded.auto_accept_applications,
    requires_approval = excluded.requires_approval,
    notes = excluded.notes;

  perform public.csf_log_audit('season.registration', 'csf_seasons', p_season_id::text, null, p_settings);
end;
$$;
grant execute on function public.csf_update_season_registration(uuid, jsonb) to authenticated;

commit;
