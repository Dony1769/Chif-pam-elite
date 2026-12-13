-- CSFMMPH — Ligue des Champions de l'édition suivante, barrage à 5.
--
-- 1. Les qualifications vers la Ligue des Champions visent la saison de
--    l'édition suivante : les qualifiés de A sont enregistrés (pending) à la
--    clôture de A, puis placés à l'ouverture de B. La LdC de B se joue donc en
--    parallèle des championnats de B.
-- 2. Le barrage ne reçoit que le 5e de chaque ligue : 5 players, les 4
--    premiers rejoignent la LdC.
-- 3. Un remplacement décidé par un ADM principal dans un championnat principal
--    suit le player en Ligue des Champions de la même édition.
-- 4. La règle d'engagement unique ne considère que les championnats principaux :
--    jouer la LdC ne bloque pas une candidature en ligue, et inversement.

begin;

-- 1. Qualification vers l'édition suivante ----------------------------------

create or replace function public.csf_apply_qualifications(p_source_season_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_rule record;
  v_target uuid;
  v_row record;
  v_q uuid;
  v_count int := 0;
  v_next_edition boolean;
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
    select exists (
      select 1 from public.csf_championships c
      where c.id = v_rule.target_championship_id
        and c.name ~* '\mchampions?\M'
        and c.name !~* 'barrage'
    ) into v_next_edition;

    if v_next_edition then
      -- La LdC se joue l'édition suivante : la qualification reste en attente
      -- tant que cette édition n'est pas ouverte.
      select s.id into v_target
      from public.csf_seasons s
      join public.csf_season_registration_settings rs on rs.season_id = s.id
      where s.championship_id = v_rule.target_championship_id
        and s.status = 'registration'
        and s.edition_no is distinct from v_season.edition_no
        and (rs.registration_opens_at is null or rs.registration_opens_at <= now())
        and (rs.registration_closes_at is null or rs.registration_closes_at >= now())
      order by s.created_at
      limit 1;
    else
      select s.id into v_target
      from public.csf_seasons s
      join public.csf_season_registration_settings rs on rs.season_id = s.id
      where s.championship_id = v_rule.target_championship_id
        and s.status = 'registration'
        and s.edition_no is not distinct from v_season.edition_no
        and (rs.registration_opens_at is null or rs.registration_opens_at <= now())
        and (rs.registration_closes_at is null or rs.registration_closes_at >= now())
      order by s.start_date desc nulls last, s.created_at desc
      limit 1;
    end if;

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

-- 2. Candidatures : barrage fermé, engagement limité aux championnats principaux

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

  -- Engagement unique : participation active ou candidature en cours sur une
  -- saison qui chevauche la période visée. Seuls les championnats principaux
  -- comptent : la LdC et le barrage se jouent en plus de la ligue.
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

-- 3. Remplacement : la place en Ligue des Champions suit le player -----------

create or replace function public.csf_replace_participant(
  p_participation_id uuid, p_member_id uuid, p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_participation public.csf_participations;
  v_season public.csf_seasons;
  v_outgoing public.csf_members;
  v_incoming public.csf_members;
  v_cl record;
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

  -- Un championnat principal emmène sa place en Ligue des Champions de la même
  -- édition. Les autres compétitions (coupes, barrage) ne propagent rien.
  if exists (
    select 1 from public.csf_championships c
    where c.id = v_season.championship_id
      and coalesce(c.kind, 'league') = 'league'
      and c.name !~* '\mchampions?\M'
  ) then
    for v_cl in
      select p.id as participation_id, s.id as season_id
      from public.csf_seasons s
      join public.csf_championships c on c.id = s.championship_id
      join public.csf_participations p
        on p.season_id = s.id
       and p.member_id = v_participation.member_id
       and p.status = 'active'
      where c.name ~* '\mchampions?\M'
        and c.name !~* 'barrage'
        and s.edition_no is not distinct from v_season.edition_no
        and s.id <> v_season.id
        and s.status not in ('completed', 'archived')
        and not exists (
          select 1 from public.csf_participations x
          where x.season_id = s.id and x.member_id = p_member_id
        )
      order by s.created_at
    loop
      update public.csf_participations
         set member_id = p_member_id
       where id = v_cl.participation_id;
      perform public.csf_log_audit('participation.replace.champions', 'csf_participations',
        v_cl.participation_id::text,
        jsonb_build_object('member_id', v_participation.member_id, 'season_id', v_cl.season_id),
        jsonb_build_object('member_id', p_member_id),
        nullif(btrim(coalesce(p_reason, '')), ''));
      perform public.csf_notify(v_participation.member_id, 'participation',
        'Place en Ligue des Champions transférée',
        'Votre place en Ligue des Champions a suivi votre équipe.',
        '/csfmmph/seasons/' || v_cl.season_id::text);
      perform public.csf_notify(p_member_id, 'participation', 'Ligue des Champions',
        'Vous reprenez aussi la place en Ligue des Champions de cette équipe.',
        '/csfmmph/seasons/' || v_cl.season_id::text);
    end loop;
  end if;

  return v_participation.id;
end;
$$;
revoke execute on function public.csf_replace_participant(uuid, uuid, text) from public, anon;
grant execute on function public.csf_replace_participant(uuid, uuid, text) to authenticated;

-- 4. Normalisation du barrage en cours --------------------------------------

-- Le barrage ne compte plus qu'un player par ligue : les saisons encore vides
-- passent à 5 places et les règles de qualification se réduisent au 5e.
update public.csf_season_registration_settings rs
   set max_participants = 5
  from public.csf_seasons s
  join public.csf_championships c on c.id = s.championship_id
 where rs.season_id = s.id
   and c.name ~* 'barrage'
   and s.status in ('draft', 'registration')
   and not exists (
     select 1 from public.csf_participations p where p.season_id = s.id
   );

update public.csf_championship_qualification_rules r
   set position_to = r.position_from
  from public.csf_championships c
 where c.id = r.target_championship_id
   and c.name ~* 'barrage'
   and r.active
   and r.position_to <> r.position_from;

commit;
