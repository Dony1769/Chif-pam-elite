-- CSFMMPH - la Champions League ne recoit pas de candidatures.
-- Les qualifies viennent de la cloture de saison (csf_apply_qualifications)
-- ou d'un ajout manuel par un ADM principal.

begin;

create or replace function public.csf_submit_application(
  p_season_id uuid, p_club_id uuid default null, p_message text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.csf_require_member();
  v_season public.csf_seasons;
  v_settings public.csf_season_registration_settings;
  v_capacity record;
  v_app public.csf_season_applications;
  v_status text := 'pending';
  v_waitlist int;
begin
  v_season := public.csf_assert_season_editable(p_season_id);
  if v_season.status <> 'registration' then
    raise exception 'CSFMMPH: les inscriptions ne sont pas ouvertes.' using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from public.csf_championships c
    where c.id = v_season.championship_id
      and c.name ~* '\mchampions?\M'
  ) then
    raise exception 'CSFMMPH: la Champions League est reservee aux qualifies de fin de saison.'
      using errcode = 'check_violation';
  end if;
  select * into v_settings from public.csf_season_registration_settings where season_id = p_season_id;
  if v_settings.registration_opens_at is not null and now() < v_settings.registration_opens_at then
    raise exception 'CSFMMPH: les inscriptions ne sont pas encore ouvertes.' using errcode = 'check_violation';
  end if;
  if v_settings.registration_closes_at is not null and now() > v_settings.registration_closes_at then
    raise exception 'CSFMMPH: les inscriptions sont closes.' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.csf_season_applications a
    where a.season_id = p_season_id and a.member_id = v_uid
      and a.status in ('pending', 'accepted', 'waitlisted')
  ) then
    raise exception 'CSFMMPH: une candidature active existe déjà.' using errcode = 'unique_violation';
  end if;
  if p_club_id is not null then
    if not exists (select 1 from public.csf_season_clubs sc where sc.season_id = p_season_id and sc.club_id = p_club_id and sc.active) then
      raise exception 'CSFMMPH: ce club n''est pas autorisé pour cette saison.' using errcode = 'check_violation';
    end if;
  elsif coalesce(v_settings.team_selection_enabled, false) then
    raise exception 'CSFMMPH: un club est obligatoire pour candidater.' using errcode = 'check_violation';
  end if;

  select * into v_capacity from public.csf_season_capacity(p_season_id);
  if v_capacity.maximum is not null and v_capacity.used >= v_capacity.maximum then
    if coalesce(v_settings.waitlist_enabled, true) then
      select coalesce(max(waitlist_position), 0) + 1 into v_waitlist
      from public.csf_season_applications
      where season_id = p_season_id and status = 'waitlisted';
      v_status := 'waitlisted';
    else
      raise exception 'CSFMMPH: aucune place disponible.' using errcode = 'check_violation';
    end if;
  end if;

  insert into public.csf_season_applications
    (season_id, member_id, club_id, status, message, waitlist_position)
  values
    (p_season_id, v_uid, p_club_id, v_status,
     nullif(btrim(coalesce(p_message, '')), ''), v_waitlist)
  returning * into v_app;

  perform public.csf_notify(v_uid, 'application', 'Candidature enregistrée',
    case when v_status = 'waitlisted' then 'Vous êtes sur la liste d''attente.'
         else 'Votre candidature est en attente de décision.' end,
    '/csfmmph/seasons/' || p_season_id::text);
  perform public.csf_log_audit('application.submit', 'csf_season_applications', v_app.id::text,
    null, jsonb_build_object('season_id', p_season_id, 'club_id', p_club_id, 'status', v_status));

  if v_status = 'pending' and coalesce(v_settings.auto_accept_applications, false) and not coalesce(v_settings.requires_approval, true) then
    perform public.csf_accept_application_internal(v_app.id);
    v_status := 'accepted';
  end if;
  return jsonb_build_object('application_id', v_app.id, 'status', v_status);
end;
$$;

grant execute on function public.csf_submit_application(uuid, uuid, text) to authenticated;

commit;
