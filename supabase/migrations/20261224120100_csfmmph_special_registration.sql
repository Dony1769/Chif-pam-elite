-- CSFMMPH — les compétitions spéciales échappent à l'engagement unique.
--
-- `csf_submit_application` refusait toute candidature à un player déjà engagé
-- dans un championnat principal. Les coupes hors cycle (Coupe du Monde, Ligue
-- des Nations, Nouvelle Saison, Nouvel An, Week-end Challenge) et la Supercoupe
-- se jouent en parallèle des ligues : la règle ne s'applique plus qu'aux
-- compétitions `category = 'main'`.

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
  v_engagement_source text;
  v_engagement_status text;
  v_engagement_championship text;
  v_engagement_label text;
  v_category text;
begin
  v_season := public.csf_assert_season_editable(p_season_id);
  select c.category into v_category from public.csf_championships c where c.id = v_season.championship_id;
  if v_season.status <> 'registration' then
    raise exception 'CSFMMPH: les inscriptions ne sont pas ouvertes.' using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from public.csf_championships c
    where c.id = v_season.championship_id
      and c.name ~* '\mchampions?\M'
  ) then
    if exists (
      select 1 from public.csf_championships c
      where c.id = v_season.championship_id and c.name ~* 'barrage'
    ) then
      raise exception 'CSFMMPH: le barrage de la Ligue des Champions est réservé aux qualifiés (5e de chaque ligue).'
        using errcode = 'check_violation';
    end if;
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

  -- Engagement unique : les compétitions spéciales (coupes hors cycle, sélections)
  -- restent ouvertes aux players déjà engagés dans un championnat principal.
  if v_category = 'main' then
  -- Seuls les championnats principaux comptent : la LdC et le barrage se
  -- jouent en plus de la ligue.
  select e.source, e.status, e.championship, e.label
    into v_engagement_source, v_engagement_status, v_engagement_championship, v_engagement_label
  from (
    select 'participation'::text as source, 'active'::text as status,
           coalesce(c.name, 'un championnat') as championship, s.label
      from public.csf_participations p
      join public.csf_seasons s on s.id = p.season_id
      left join public.csf_championships c on c.id = s.championship_id
     where p.member_id = v_uid
       and p.status = 'active'
       and p.season_id <> p_season_id
       and s.status not in ('completed', 'archived')
       and coalesce(c.kind, 'league') = 'league'
       and coalesce(c.name, '') !~* '\mchampions?\M'
       and (
         (s.start_date is not null and s.end_date is not null
          and v_season.start_date is not null and v_season.end_date is not null
          and s.start_date <= v_season.end_date and v_season.start_date <= s.end_date)
         or lower(btrim(s.label)) = lower(btrim(v_season.label))
       )
    union all
    select 'application'::text, a.status,
           coalesce(c.name, 'un championnat'), s.label
      from public.csf_season_applications a
      join public.csf_seasons s on s.id = a.season_id
      left join public.csf_championships c on c.id = s.championship_id
     where a.member_id = v_uid
       and a.season_id <> p_season_id
       and a.status in ('pending', 'accepted', 'waitlisted')
       and s.status not in ('completed', 'archived')
       and coalesce(c.kind, 'league') = 'league'
       and coalesce(c.name, '') !~* '\mchampions?\M'
       and (
         (s.start_date is not null and s.end_date is not null
          and v_season.start_date is not null and v_season.end_date is not null
          and s.start_date <= v_season.end_date and v_season.start_date <= s.end_date)
         or lower(btrim(s.label)) = lower(btrim(v_season.label))
       )
  ) e
  order by case
    when e.source = 'participation' then 0
    when e.status = 'accepted' then 1
    when e.status = 'pending' then 2
    else 3
  end
  limit 1;

  if v_engagement_source is not null then
    raise exception 'CSFMMPH: %', case
      when v_engagement_source = 'participation' then
        format('vous êtes déjà engagé dans %s (saison %s) : un player ne peut disputer qu''un championnat à la fois. Aucune autre candidature n''est acceptée.',
          v_engagement_championship, v_engagement_label)
      when v_engagement_status = 'accepted' then
        format('votre candidature est déjà acceptée dans %s (saison %s) : un player ne peut disputer qu''un championnat à la fois.',
          v_engagement_championship, v_engagement_label)
      when v_engagement_status = 'waitlisted' then
        format('vous êtes sur la liste d''attente de %s (saison %s) : retirez cette candidature ou attendez la décision avant d''en déposer une autre.',
          v_engagement_championship, v_engagement_label)
      else
        format('vous avez déjà une candidature en attente dans %s (saison %s) : retirez-la ou attendez la décision avant d''en déposer une autre.',
          v_engagement_championship, v_engagement_label)
    end using errcode = 'check_violation';
  end if;
  end if;

  if p_club_id is not null then
    if not exists (select 1 from public.csf_season_clubs sc where sc.season_id = p_season_id and sc.club_id = p_club_id and sc.active) then
      raise exception 'CSFMMPH: ce club n''est pas autorisé pour cette saison.' using errcode = 'check_violation';
    end if;
    if not coalesce(v_settings.allow_duplicate_clubs, false) then
      perform pg_advisory_xact_lock(hashtextextended(p_season_id::text || ':' || p_club_id::text, 0));
      if exists (
        select 1 from public.csf_season_applications a
        where a.season_id = p_season_id and a.club_id = p_club_id
          and a.status in ('pending', 'accepted', 'waitlisted')
      ) or exists (
        select 1 from public.csf_participations p
        where p.season_id = p_season_id and p.club_id = p_club_id and p.status = 'active'
      ) then
        raise exception 'CSFMMPH: ce club est déjà réservé par un autre joueur pour cette saison.'
          using errcode = 'unique_violation';
      end if;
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
