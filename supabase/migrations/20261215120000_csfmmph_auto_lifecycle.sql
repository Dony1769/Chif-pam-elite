-- CSFMMPH — cycle automatique.
--
-- 1. Les inscriptions restent ouvertes tant que l'effectif n'est pas complet ;
--    le calendrier est généré quand le dernier player arrive.
-- 2. La saison se clôture dès que son dernier match est validé (et, en secours,
--    à la création de la saison suivante du même championnat).
-- 3. Un ADM principal peut remplacer un player en cours de saison : la
--    participation (équipe, logo, statistiques, résultats) est conservée.

begin;

-- Remplacement d'un player ---------------------------------------------------

create or replace function public.csf_replace_participant(
  p_participation_id uuid, p_member_id uuid, p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_participation public.csf_participations;
  v_season public.csf_seasons;
  v_outgoing public.csf_members;
  v_incoming public.csf_members;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: le remplacement d''un player est réservé aux ADM principaux.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_participation from public.csf_participations
   where id = p_participation_id for update;
  if v_participation.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  if v_participation.status <> 'active' then
    raise exception 'CSFMMPH: seule une participation active peut être remplacée.'
      using errcode = 'check_violation';
  end if;
  v_season := public.csf_assert_season_editable(v_participation.season_id);
  if v_season.status in ('completed', 'archived') or v_season.closed_at is not null then
    raise exception 'CSFMMPH: saison clôturée, remplacement impossible.'
      using errcode = 'check_violation';
  end if;
  if p_member_id = v_participation.member_id then
    return v_participation.id;
  end if;

  select * into v_incoming from public.csf_members where id = p_member_id;
  if v_incoming.id is null or v_incoming.status <> 'active' then
    raise exception 'CSFMMPH: membre introuvable ou inactif.' using errcode = 'no_data_found';
  end if;
  if exists (
    select 1 from public.csf_participations
    where season_id = v_participation.season_id and member_id = p_member_id
  ) then
    raise exception 'CSFMMPH: ce player participe déjà à cette saison.'
      using errcode = 'unique_violation';
  end if;
  select * into v_outgoing from public.csf_members where id = v_participation.member_id;

  -- La participation porte l'équipe : club, logo, statistiques et résultats
  -- restent attachés, seul le player change.
  update public.csf_participations
     set member_id = p_member_id
   where id = v_participation.id;

  perform public.csf_log_audit('participation.replace', 'csf_participations',
    v_participation.id::text,
    jsonb_build_object('member_id', v_participation.member_id, 'nickname', v_outgoing.nickname),
    jsonb_build_object('member_id', p_member_id, 'nickname', v_incoming.nickname),
    nullif(btrim(coalesce(p_reason, '')), ''));
  perform public.csf_notify(v_participation.member_id, 'participation', 'Participation transférée',
    'Votre place dans ce championnat a été transférée à un autre player.',
    '/csfmmph/seasons/' || v_participation.season_id::text);
  perform public.csf_notify(p_member_id, 'participation', 'Participation confirmée',
    'Vous reprenez une équipe en cours de saison.',
    '/csfmmph/seasons/' || v_participation.season_id::text);
  return v_participation.id;
end;
$$;
revoke execute on function public.csf_replace_participant(uuid, uuid, text) from public, anon;
grant execute on function public.csf_replace_participant(uuid, uuid, text) to authenticated;

-- Clôture automatique --------------------------------------------------------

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
  -- Une phase éliminatoire encore vide attend sa génération : on ne clôture pas.
  select count(*) into v_open_phases from public.csf_season_phases ph
   where ph.season_id = p_season_id
     and ph.phase_type <> 'league'
     and ph.status <> 'complete';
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

-- Création de saison : clôture de la précédente ------------------------------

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
  v_previous record;
  v_open_matches int;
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

  -- Une nouvelle saison clôture celle qui la précède : la clôture calcule le
  -- classement final, attribue les trophées, archive et place les qualifiés.
  for v_previous in
    select id, label from public.csf_seasons
     where championship_id = p_championship_id
       and status <> 'archived'
     order by created_at
  loop
    select count(*) into v_open_matches from public.csf_matches
     where season_id = v_previous.id and status not in ('validated', 'forfeit', 'cancelled');
    if v_open_matches > 0 then
      raise exception 'CSFMMPH: la saison % a encore % match(s) ouvert(s).',
        v_previous.label, v_open_matches using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.csf_matches where season_id = v_previous.id) then
      perform public.csf_close_season_v2(v_previous.id);
    else
      update public.csf_seasons
         set status = 'archived', closed_at = now(), archived_at = now()
       where id = v_previous.id;
    end if;
  end loop;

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

-- Rattrapage : saisons programmées avant l'effectif complet ------------------

-- Le calendrier était auparavant généré à la main, ce qui fermait les
-- inscriptions sans effectif complet. Ces saisons n'ont aucun résultat : on
-- supprime le calendrier et on rouvre les inscriptions.
create temporary table csf_reopened_seasons on commit drop as
select s.id
  from public.csf_seasons s
 where s.status = 'scheduled'
   and exists (select 1 from public.csf_matches m where m.season_id = s.id)
   and not exists (
     select 1 from public.csf_match_results r
     join public.csf_matches m on m.id = r.match_id
     where m.season_id = s.id
   )
   and exists (
     select 1 from public.csf_season_registration_settings st
     where st.season_id = s.id
       and st.max_participants is not null
       and st.max_participants > (
         select count(*) from public.csf_participations p
         where p.season_id = s.id and p.status = 'active'
       )
   );

delete from public.csf_matches m
 using csf_reopened_seasons r
 where m.season_id = r.id;

update public.csf_seasons s
   set status = 'registration',
       match_count = 0,
       closed_at = null,
       ready_to_close_at = null
  from csf_reopened_seasons r
 where s.id = r.id;

commit;
