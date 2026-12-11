-- CSFMMPH — rattrapage des migrations non appliquées en production.
--
-- Contexte : l'intégration GitHub de Supabase n'a plus déployé de migration
-- après le commit #33 (cycle de saison). Les fichiers ci-dessous sont donc
-- absents de la base de production, alors que le code Vercel les utilise.
--
-- Utilisation : Supabase Dashboard → SQL Editor → coller ce fichier → Run.
-- Toutes les instructions sont idempotentes (create or replace, drop policy
-- if exists, insert ... on conflict do nothing), donc rejouables sans risque.
--
-- Vérification ensuite :
--   select p.proname
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public'
--     and p.proname in ('csf_admin_participations','csf_admin_season_clubs',
--                       'csf_clear_participation_logo','csf_season_available_clubs');
--   select count(*) as clubs_par_saison from public.csf_season_clubs;
--
-- Puis, dans l'application : /csfmmph/admin/championships
--
-- (Généré automatiquement à partir de supabase/migrations/.)

-- ===== 20261211103000_csfmmph_podium_season_guard.sql =====
-- CSFMMPH — podium : refus d'une saison inexistante.
-- csf_season_podium_v2 renvoyait une ligne de NULL pour un UUID inconnu,
-- contrairement à csf_season_podium. Ce garde-fou aligne les deux fonctions.

begin;

create or replace function public.csf_season_podium_v2(p_season_id uuid)
returns table (champion uuid, runner_up uuid, third_place uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  v_final public.csf_ties;
  v_third public.csf_ties;
  v_match public.csf_matches;
begin
  if not exists (select 1 from public.csf_seasons s where s.id = p_season_id) then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;

  select coalesce(
    (select p.phase_type from public.csf_season_phases p
      where p.season_id = p_season_id and p.phase_type in ('knockout', 'playoff')
      order by p.ordinal desc limit 1),
    (select s.settings_snapshot ->> 'legacy_kind' from public.csf_seasons s where s.id = p_season_id)
  ) into v_kind;

  if exists (
    select 1 from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('knockout', 'playoff')
  ) then
    select t.* into v_final from public.csf_ties t
    join public.csf_season_phases p on p.id = t.phase_id
    where p.season_id = p_season_id and p.phase_type in ('knockout', 'playoff')
      and t.bracket_slot = 1 and t.winner_participation_id is not null
    order by p.ordinal desc limit 1;
    if v_final.id is null then
      select m.* into v_match from public.csf_matches m
      join public.csf_season_phases p on p.id = m.phase_id
      where p.season_id = p_season_id and m.stage in ('knockout', 'playoff')
        and m.bracket_slot = 1 and m.status in ('validated', 'forfeit')
      order by p.ordinal desc limit 1;
      if v_match.id is not null then
        champion := v_match.winner_participation_id;
        runner_up := case when champion = v_match.home_participation_id
                          then v_match.away_participation_id
                          else v_match.home_participation_id end;
      end if;
    else
      champion := v_final.winner_participation_id;
      runner_up := case when champion = v_final.home_participation_id
                        then v_final.away_participation_id
                        else v_final.home_participation_id end;
    end if;

    select t.* into v_third from public.csf_ties t
    join public.csf_season_phases p on p.id = t.phase_id
    where p.season_id = p_season_id and p.phase_type = 'placement'
      and t.bracket_slot = 1 and t.winner_participation_id is not null
    limit 1;
    if v_third.id is not null then
      third_place := v_third.winner_participation_id;
    end if;
    if third_place is null then
      select m.winner_participation_id into third_place
      from public.csf_matches m
      join public.csf_season_phases p on p.id = m.phase_id
      where p.season_id = p_season_id
        and m.stage = 'placement'
        and m.winner_participation_id is not null
        and m.status in ('validated', 'forfeit')
      order by p.ordinal desc
      limit 1;
    end if;
    return next;
    return;
  end if;

  if v_kind in ('league_single', 'league_double') then
    select st.participation_id into champion
    from public.csf_season_standings(p_season_id) st where st."position" = 1;
    select st.participation_id into runner_up
    from public.csf_season_standings(p_season_id) st where st."position" = 2;
    select st.participation_id into third_place
    from public.csf_season_standings(p_season_id) st where st."position" = 3;
    return next;
    return;
  end if;

  select st.participation_id into champion
  from public.csf_phase_standings((
    select p.id from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('league', 'group')
    order by p.ordinal limit 1
  )) st where st."position" = 1;
  select st.participation_id into runner_up
  from public.csf_phase_standings((
    select p.id from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('league', 'group')
    order by p.ordinal limit 1
  )) st where st."position" = 2;
  select st.participation_id into third_place
  from public.csf_phase_standings((
    select p.id from public.csf_season_phases p
    where p.season_id = p_season_id and p.phase_type in ('league', 'group')
    order by p.ordinal limit 1
  )) st where st."position" = 3;
  return next;
end;
$$;

revoke all on function public.csf_season_podium_v2(uuid) from public, anon;
grant execute on function public.csf_season_podium_v2(uuid) to authenticated;

commit;

-- ===== 20261211120000_csfmmph_champions_applications_closed.sql =====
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

-- ===== 20261211130000_csfmmph_league_clubs.sql =====
-- CSFMMPH — clubs des grands championnats européens et réservation exclusive.
--
-- 1. `csf_season_available_clubs` expose les clubs encore libres d'une saison
--    (aucune identité de joueur n'est exposée).
-- 2. `csf_submit_application` refuse un club déjà réservé par un autre joueur.
-- 3. Catalogue des clubs réels rattachés à chaque championnat européen.
-- 4. Rattachement aux saisons ouvertes et sélection du club obligatoire.

begin;

-- 1. Clubs encore disponibles pour une saison -------------------------------

create or replace function public.csf_season_available_clubs(p_season_id uuid)
returns setof public.csf_clubs
language sql stable security definer set search_path = '' as $$
  select c.*
  from public.csf_season_clubs sc
  join public.csf_clubs c on c.id = sc.club_id
  where sc.season_id = p_season_id
    and sc.active
    and c.active
    and (
      coalesce((
        select st.allow_duplicate_clubs
        from public.csf_season_registration_settings st
        where st.season_id = p_season_id
      ), false)
      or (
        not exists (
          select 1 from public.csf_season_applications a
          where a.season_id = p_season_id
            and a.club_id = c.id
            and a.status in ('pending', 'accepted', 'waitlisted')
        )
        and not exists (
          select 1 from public.csf_participations p
          where p.season_id = p_season_id
            and p.club_id = c.id
            and p.status = 'active'
        )
      )
    )
  order by c.name;
$$;

grant execute on function public.csf_season_available_clubs(uuid) to anon, authenticated;

-- 2. Candidature : un club = un seul joueur par saison ----------------------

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

-- 3. Catalogue des clubs européens ------------------------------------------
-- Un club n'est créé que si le championnat correspondant existe déjà.

with league(key, pattern) as (
  values
    ('ligue-1', 'ligue\s*1'),
    ('la-liga', 'la\s*liga'),
    ('premier-league', 'premier\s*league'),
    ('serie-a', 'serie\s*a'),
    ('bundesliga', 'bundesliga')
),
catalog(league_key, slug, name, short_name, country) as (
  values
    ('ligue-1', 'paris-saint-germain', 'Paris Saint-Germain', 'PSG', 'France'),
    ('ligue-1', 'olympique-de-marseille', 'Olympique de Marseille', 'OM', 'France'),
    ('ligue-1', 'as-monaco', 'AS Monaco', 'ASM', 'France'),
    ('ligue-1', 'olympique-lyonnais', 'Olympique Lyonnais', 'OL', 'France'),
    ('ligue-1', 'losc-lille', 'LOSC Lille', 'LOSC', 'France'),
    ('ligue-1', 'ogc-nice', 'OGC Nice', 'OGCN', 'France'),
    ('ligue-1', 'rc-lens', 'RC Lens', 'RCL', 'France'),
    ('ligue-1', 'stade-rennais', 'Stade Rennais', 'SRFC', 'France'),
    ('ligue-1', 'rc-strasbourg', 'RC Strasbourg', 'RCSA', 'France'),
    ('ligue-1', 'fc-nantes', 'FC Nantes', 'FCN', 'France'),
    ('ligue-1', 'stade-brestois', 'Stade Brestois', 'SB29', 'France'),
    ('ligue-1', 'toulouse-fc', 'Toulouse FC', 'TFC', 'France'),
    ('ligue-1', 'montpellier-hsc', 'Montpellier HSC', 'MHSC', 'France'),
    ('ligue-1', 'stade-de-reims', 'Stade de Reims', 'SDR', 'France'),
    ('ligue-1', 'le-havre-ac', 'Le Havre AC', 'HAC', 'France'),
    ('ligue-1', 'aj-auxerre', 'AJ Auxerre', 'AJA', 'France'),
    ('ligue-1', 'angers-sco', 'Angers SCO', 'SCO', 'France'),
    ('ligue-1', 'as-saint-etienne', 'AS Saint-Étienne', 'ASSE', 'France'),
    ('la-liga', 'real-madrid', 'Real Madrid', 'Real', 'Espagne'),
    ('la-liga', 'fc-barcelone', 'FC Barcelone', 'Barça', 'Espagne'),
    ('la-liga', 'atletico-madrid', 'Atlético Madrid', 'Atleti', 'Espagne'),
    ('la-liga', 'athletic-bilbao', 'Athletic Bilbao', 'Athletic', 'Espagne'),
    ('la-liga', 'real-sociedad', 'Real Sociedad', 'La Real', 'Espagne'),
    ('la-liga', 'villarreal-cf', 'Villarreal CF', 'Villarreal', 'Espagne'),
    ('la-liga', 'real-betis', 'Real Betis', 'Betis', 'Espagne'),
    ('la-liga', 'seville-fc', 'Séville FC', 'Sevilla', 'Espagne'),
    ('la-liga', 'valence-cf', 'Valence CF', 'Valencia', 'Espagne'),
    ('la-liga', 'gerone-fc', 'Gérone FC', 'Girona', 'Espagne'),
    ('la-liga', 'ca-osasuna', 'CA Osasuna', 'Osasuna', 'Espagne'),
    ('la-liga', 'celta-vigo', 'Celta Vigo', 'Celta', 'Espagne'),
    ('la-liga', 'rayo-vallecano', 'Rayo Vallecano', 'Rayo', 'Espagne'),
    ('la-liga', 'rcd-majorque', 'RCD Majorque', 'Mallorca', 'Espagne'),
    ('la-liga', 'getafe-cf', 'Getafe CF', 'Getafe', 'Espagne'),
    ('la-liga', 'deportivo-alaves', 'Deportivo Alavés', 'Alavés', 'Espagne'),
    ('la-liga', 'ud-las-palmas', 'UD Las Palmas', 'Las Palmas', 'Espagne'),
    ('la-liga', 'rcd-espanyol', 'RCD Espanyol', 'Espanyol', 'Espagne'),
    ('la-liga', 'cd-leganes', 'CD Leganés', 'Leganés', 'Espagne'),
    ('la-liga', 'real-valladolid', 'Real Valladolid', 'Valladolid', 'Espagne'),
    ('premier-league', 'manchester-city', 'Manchester City', 'Man City', 'Angleterre'),
    ('premier-league', 'arsenal', 'Arsenal', 'Arsenal', 'Angleterre'),
    ('premier-league', 'liverpool', 'Liverpool', 'Liverpool', 'Angleterre'),
    ('premier-league', 'manchester-united', 'Manchester United', 'Man United', 'Angleterre'),
    ('premier-league', 'chelsea', 'Chelsea', 'Chelsea', 'Angleterre'),
    ('premier-league', 'tottenham-hotspur', 'Tottenham Hotspur', 'Spurs', 'Angleterre'),
    ('premier-league', 'newcastle-united', 'Newcastle United', 'Newcastle', 'Angleterre'),
    ('premier-league', 'aston-villa', 'Aston Villa', 'Villa', 'Angleterre'),
    ('premier-league', 'brighton', 'Brighton & Hove Albion', 'Brighton', 'Angleterre'),
    ('premier-league', 'west-ham-united', 'West Ham United', 'West Ham', 'Angleterre'),
    ('premier-league', 'crystal-palace', 'Crystal Palace', 'Palace', 'Angleterre'),
    ('premier-league', 'everton', 'Everton', 'Everton', 'Angleterre'),
    ('premier-league', 'fulham', 'Fulham', 'Fulham', 'Angleterre'),
    ('premier-league', 'brentford', 'Brentford', 'Brentford', 'Angleterre'),
    ('premier-league', 'wolverhampton', 'Wolverhampton', 'Wolves', 'Angleterre'),
    ('premier-league', 'nottingham-forest', 'Nottingham Forest', 'Forest', 'Angleterre'),
    ('premier-league', 'afc-bournemouth', 'AFC Bournemouth', 'Bournemouth', 'Angleterre'),
    ('premier-league', 'leicester-city', 'Leicester City', 'Leicester', 'Angleterre'),
    ('premier-league', 'ipswich-town', 'Ipswich Town', 'Ipswich', 'Angleterre'),
    ('premier-league', 'southampton', 'Southampton', 'Saints', 'Angleterre'),
    ('serie-a', 'inter-milan', 'Inter Milan', 'Inter', 'Italie'),
    ('serie-a', 'ac-milan', 'AC Milan', 'Milan', 'Italie'),
    ('serie-a', 'juventus', 'Juventus', 'Juve', 'Italie'),
    ('serie-a', 'napoli', 'Napoli', 'Napoli', 'Italie'),
    ('serie-a', 'as-roma', 'AS Roma', 'Roma', 'Italie'),
    ('serie-a', 'lazio', 'Lazio', 'Lazio', 'Italie'),
    ('serie-a', 'atalanta', 'Atalanta', 'Atalanta', 'Italie'),
    ('serie-a', 'fiorentina', 'Fiorentina', 'Viola', 'Italie'),
    ('serie-a', 'bologne', 'Bologne', 'Bologna', 'Italie'),
    ('serie-a', 'torino', 'Torino', 'Toro', 'Italie'),
    ('serie-a', 'udinese', 'Udinese', 'Udinese', 'Italie'),
    ('serie-a', 'genoa', 'Genoa', 'Genoa', 'Italie'),
    ('serie-a', 'cagliari', 'Cagliari', 'Cagliari', 'Italie'),
    ('serie-a', 'empoli', 'Empoli', 'Empoli', 'Italie'),
    ('serie-a', 'hellas-verone', 'Hellas Vérone', 'Verona', 'Italie'),
    ('serie-a', 'lecce', 'Lecce', 'Lecce', 'Italie'),
    ('serie-a', 'parme', 'Parme', 'Parma', 'Italie'),
    ('serie-a', 'come', 'Côme', 'Como', 'Italie'),
    ('serie-a', 'monza', 'Monza', 'Monza', 'Italie'),
    ('serie-a', 'venise', 'Venise', 'Venezia', 'Italie'),
    ('bundesliga', 'bayern-munich', 'Bayern Munich', 'Bayern', 'Allemagne'),
    ('bundesliga', 'borussia-dortmund', 'Borussia Dortmund', 'BVB', 'Allemagne'),
    ('bundesliga', 'rb-leipzig', 'RB Leipzig', 'Leipzig', 'Allemagne'),
    ('bundesliga', 'bayer-leverkusen', 'Bayer Leverkusen', 'Leverkusen', 'Allemagne'),
    ('bundesliga', 'eintracht-francfort', 'Eintracht Francfort', 'SGE', 'Allemagne'),
    ('bundesliga', 'vfb-stuttgart', 'VfB Stuttgart', 'Stuttgart', 'Allemagne'),
    ('bundesliga', 'vfl-wolfsbourg', 'VfL Wolfsbourg', 'Wolfsburg', 'Allemagne'),
    ('bundesliga', 'sc-fribourg', 'SC Fribourg', 'Freiburg', 'Allemagne'),
    ('bundesliga', 'tsg-hoffenheim', 'TSG Hoffenheim', 'Hoffenheim', 'Allemagne'),
    ('bundesliga', 'werder-breme', 'Werder Brême', 'Werder', 'Allemagne'),
    ('bundesliga', 'fc-augsbourg', 'FC Augsbourg', 'Augsburg', 'Allemagne'),
    ('bundesliga', 'mayence-05', 'Mayence 05', 'Mainz', 'Allemagne'),
    ('bundesliga', 'borussia-monchengladbach', 'Borussia Mönchengladbach', 'Gladbach', 'Allemagne'),
    ('bundesliga', 'union-berlin', 'Union Berlin', 'Union', 'Allemagne'),
    ('bundesliga', 'vfl-bochum', 'VfL Bochum', 'Bochum', 'Allemagne'),
    ('bundesliga', 'fc-heidenheim', 'FC Heidenheim', 'Heidenheim', 'Allemagne'),
    ('bundesliga', 'fc-st-pauli', 'FC St. Pauli', 'St. Pauli', 'Allemagne'),
    ('bundesliga', 'holstein-kiel', 'Holstein Kiel', 'Kiel', 'Allemagne')
),
matched as (
  select l.key as league_key, c.name as championship_name
  from league l
  join public.csf_championships c on c.name ~* l.pattern
)
insert into public.csf_clubs (slug, name, short_name, country, league_name, active)
select cat.slug, cat.name, cat.short_name, cat.country, m.championship_name, true
from catalog cat
join matched m on m.league_key = cat.league_key
on conflict (slug) do nothing;

-- 4. Rattachement des clubs aux saisons ouvertes ----------------------------

with league(key, pattern) as (
  values
    ('ligue-1', 'ligue\s*1'),
    ('la-liga', 'la\s*liga'),
    ('premier-league', 'premier\s*league'),
    ('serie-a', 'serie\s*a'),
    ('bundesliga', 'bundesliga')
),
catalog(league_key, slug) as (
  values
    ('ligue-1', 'paris-saint-germain'),
    ('ligue-1', 'olympique-de-marseille'),
    ('ligue-1', 'as-monaco'),
    ('ligue-1', 'olympique-lyonnais'),
    ('ligue-1', 'losc-lille'),
    ('ligue-1', 'ogc-nice'),
    ('ligue-1', 'rc-lens'),
    ('ligue-1', 'stade-rennais'),
    ('ligue-1', 'rc-strasbourg'),
    ('ligue-1', 'fc-nantes'),
    ('ligue-1', 'stade-brestois'),
    ('ligue-1', 'toulouse-fc'),
    ('ligue-1', 'montpellier-hsc'),
    ('ligue-1', 'stade-de-reims'),
    ('ligue-1', 'le-havre-ac'),
    ('ligue-1', 'aj-auxerre'),
    ('ligue-1', 'angers-sco'),
    ('ligue-1', 'as-saint-etienne'),
    ('la-liga', 'real-madrid'),
    ('la-liga', 'fc-barcelone'),
    ('la-liga', 'atletico-madrid'),
    ('la-liga', 'athletic-bilbao'),
    ('la-liga', 'real-sociedad'),
    ('la-liga', 'villarreal-cf'),
    ('la-liga', 'real-betis'),
    ('la-liga', 'seville-fc'),
    ('la-liga', 'valence-cf'),
    ('la-liga', 'gerone-fc'),
    ('la-liga', 'ca-osasuna'),
    ('la-liga', 'celta-vigo'),
    ('la-liga', 'rayo-vallecano'),
    ('la-liga', 'rcd-majorque'),
    ('la-liga', 'getafe-cf'),
    ('la-liga', 'deportivo-alaves'),
    ('la-liga', 'ud-las-palmas'),
    ('la-liga', 'rcd-espanyol'),
    ('la-liga', 'cd-leganes'),
    ('la-liga', 'real-valladolid'),
    ('premier-league', 'manchester-city'),
    ('premier-league', 'arsenal'),
    ('premier-league', 'liverpool'),
    ('premier-league', 'manchester-united'),
    ('premier-league', 'chelsea'),
    ('premier-league', 'tottenham-hotspur'),
    ('premier-league', 'newcastle-united'),
    ('premier-league', 'aston-villa'),
    ('premier-league', 'brighton'),
    ('premier-league', 'west-ham-united'),
    ('premier-league', 'crystal-palace'),
    ('premier-league', 'everton'),
    ('premier-league', 'fulham'),
    ('premier-league', 'brentford'),
    ('premier-league', 'wolverhampton'),
    ('premier-league', 'nottingham-forest'),
    ('premier-league', 'afc-bournemouth'),
    ('premier-league', 'leicester-city'),
    ('premier-league', 'ipswich-town'),
    ('premier-league', 'southampton'),
    ('serie-a', 'inter-milan'),
    ('serie-a', 'ac-milan'),
    ('serie-a', 'juventus'),
    ('serie-a', 'napoli'),
    ('serie-a', 'as-roma'),
    ('serie-a', 'lazio'),
    ('serie-a', 'atalanta'),
    ('serie-a', 'fiorentina'),
    ('serie-a', 'bologne'),
    ('serie-a', 'torino'),
    ('serie-a', 'udinese'),
    ('serie-a', 'genoa'),
    ('serie-a', 'cagliari'),
    ('serie-a', 'empoli'),
    ('serie-a', 'hellas-verone'),
    ('serie-a', 'lecce'),
    ('serie-a', 'parme'),
    ('serie-a', 'come'),
    ('serie-a', 'monza'),
    ('serie-a', 'venise'),
    ('bundesliga', 'bayern-munich'),
    ('bundesliga', 'borussia-dortmund'),
    ('bundesliga', 'rb-leipzig'),
    ('bundesliga', 'bayer-leverkusen'),
    ('bundesliga', 'eintracht-francfort'),
    ('bundesliga', 'vfb-stuttgart'),
    ('bundesliga', 'vfl-wolfsbourg'),
    ('bundesliga', 'sc-fribourg'),
    ('bundesliga', 'tsg-hoffenheim'),
    ('bundesliga', 'werder-breme'),
    ('bundesliga', 'fc-augsbourg'),
    ('bundesliga', 'mayence-05'),
    ('bundesliga', 'borussia-monchengladbach'),
    ('bundesliga', 'union-berlin'),
    ('bundesliga', 'vfl-bochum'),
    ('bundesliga', 'fc-heidenheim'),
    ('bundesliga', 'fc-st-pauli'),
    ('bundesliga', 'holstein-kiel')
)
insert into public.csf_season_clubs (season_id, club_id, active)
select s.id, cl.id, true
from league l
join public.csf_championships c on c.name ~* l.pattern
join public.csf_seasons s on s.championship_id = c.id and s.status <> 'archived'
join catalog cat on cat.league_key = l.key
join public.csf_clubs cl on cl.slug = cat.slug
on conflict (season_id, club_id) do nothing;

-- 5. Sélection du club obligatoire et réservation exclusive -----------------

with league(key, pattern) as (
  values
    ('ligue-1', 'ligue\s*1'),
    ('la-liga', 'la\s*liga'),
    ('premier-league', 'premier\s*league'),
    ('serie-a', 'serie\s*a'),
    ('bundesliga', 'bundesliga')
)
insert into public.csf_season_registration_settings
  (season_id, team_selection_enabled, allow_duplicate_clubs)
select s.id, true, false
from league l
join public.csf_championships c on c.name ~* l.pattern
join public.csf_seasons s on s.championship_id = c.id
where s.status in ('draft', 'registration', 'scheduled', 'running')
on conflict (season_id) do update
  set team_selection_enabled = true,
      allow_duplicate_clubs = false,
      updated_at = now();

commit;

-- ===== 20261211140000_csfmmph_participation_identity.sql =====
-- CSFMMPH — identité de participation gérée par la direction.
--
-- 1. `csf_set_season_clubs` refuse de retirer un club déjà attribué à un player.
-- 2. `csf_set_participation_club` accepte désormais l'absence de club (null)
--    pour détacher un club déjà attribué, et conserve les contrôles
--    d'appartenance à la saison et d'exclusivité.
-- 3. `csf_clear_participation_logo` détache le logo de participation sans
--    supprimer l'asset (les images restent historiques).

begin;

create or replace function public.csf_set_season_clubs(p_season_id uuid, p_club_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_club uuid;
  v_count int := 0;
  v_keep uuid[] := coalesce(p_club_ids, array[]::uuid[]);
begin
  perform public.csf_assert_season_manager(p_season_id);
  if exists (select 1 from public.csf_matches where season_id = p_season_id) then
    raise exception 'CSFMMPH: le calendrier est déjà généré.' using errcode = 'check_violation';
  end if;
  foreach v_club in array v_keep loop
    if not exists (select 1 from public.csf_clubs where id = v_club and active) then
      raise exception 'CSFMMPH: club % introuvable ou inactif.', v_club using errcode = 'no_data_found';
    end if;
  end loop;
  if exists (
    select 1 from public.csf_participations p
    where p.season_id = p_season_id and p.status = 'active'
      and p.club_id is not null
      and not (p.club_id = any (v_keep))
  ) then
    raise exception 'CSFMMPH: un club déjà attribué à un player ne peut pas être retiré du championnat.'
      using errcode = 'check_violation';
  end if;
  delete from public.csf_season_clubs where season_id = p_season_id;
  foreach v_club in array v_keep loop
    insert into public.csf_season_clubs (season_id, club_id)
    values (p_season_id, v_club) on conflict do nothing;
    v_count := v_count + 1;
  end loop;
  perform public.csf_log_audit('season.clubs', 'csf_seasons', p_season_id::text, null,
    jsonb_build_object('clubs', v_count));
  return v_count;
end;
$$;

grant execute on function public.csf_set_season_clubs(uuid, uuid[]) to authenticated;

create or replace function public.csf_set_participation_club(
  p_participation_id uuid, p_club_id uuid, p_reason text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
  v_c public.csf_clubs;
  v_settings public.csf_season_registration_settings;
begin
  select * into v_p from public.csf_participations where id = p_participation_id for update;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_p.season_id);

  if p_club_id is null then
    update public.csf_participations
       set club_id = null,
           club_name_snapshot = null,
           club_short_name_snapshot = null,
           club_logo_path_snapshot = null,
           club_primary_color = null,
           club_secondary_color = null
     where id = p_participation_id;

    perform public.csf_log_audit('participation.club', 'csf_participations', p_participation_id::text,
      jsonb_build_object('club_id', v_p.club_id, 'club_name', v_p.club_name_snapshot),
      jsonb_build_object('club_id', null, 'club_name', null), p_reason);
    return;
  end if;

  select * into v_settings from public.csf_season_registration_settings where season_id = v_p.season_id;
  select * into v_c from public.csf_clubs where id = p_club_id and active;
  if v_c.id is null then
    raise exception 'CSFMMPH: club introuvable ou inactif.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.csf_season_clubs where season_id = v_p.season_id and club_id = p_club_id and active) then
    raise exception 'CSFMMPH: ce club n''est pas autorisé pour cette saison.' using errcode = 'check_violation';
  end if;
  if not coalesce(v_settings.allow_duplicate_clubs, false) and exists (
    select 1 from public.csf_participations p
    where p.season_id = v_p.season_id and p.club_id = p_club_id
      and p.id <> v_p.id and p.status = 'active'
  ) then
    raise exception 'CSFMMPH: ce club est déjà attribué dans cette saison.' using errcode = 'unique_violation';
  end if;

  update public.csf_participations
     set club_id = v_c.id,
         club_name_snapshot = v_c.name,
         club_short_name_snapshot = v_c.short_name,
         club_logo_path_snapshot = v_c.logo_path,
         club_primary_color = v_c.primary_color,
         club_secondary_color = v_c.secondary_color
   where id = p_participation_id;

  perform public.csf_log_audit('participation.club', 'csf_participations', p_participation_id::text,
    jsonb_build_object('club_id', v_p.club_id, 'club_name', v_p.club_name_snapshot),
    jsonb_build_object('club_id', v_c.id, 'club_name', v_c.name), p_reason);
end;
$$;

grant execute on function public.csf_set_participation_club(uuid, uuid, text) to authenticated;

create or replace function public.csf_clear_participation_logo(p_participation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
begin
  select * into v_p from public.csf_participations where id = p_participation_id for update;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_p.season_id);

  update public.csf_participations set logo_asset_id = null where id = p_participation_id;

  perform public.csf_log_audit('participation.logo.remove', 'csf_participations', p_participation_id::text,
    jsonb_build_object('logo_asset_id', v_p.logo_asset_id),
    jsonb_build_object('logo_asset_id', null));
end;
$$;

grant execute on function public.csf_clear_participation_logo(uuid) to authenticated;

commit;

-- ===== 20261211170000_csfmmph_participation_admin_v2.sql =====
-- CSFMMPH — gestion du club et du logo d'un participant (direction).
--
-- 1. Les gestionnaires voient toujours les clubs rattachés à leur saison,
--    même quand la saison est encore en brouillon.
-- 2. `csf_admin_participations` et `csf_admin_season_clubs` fournissent à la
--    page d'administration la liste des participants (club + logo) et le
--    catalogue des clubs avec leur détenteur, sans dépendre de la RLS.
-- 3. `csf_set_participation_club` autorise automatiquement le club choisi
--    quand le calendrier n'est pas encore généré, pour qu'une affectation
--    ne soit jamais bloquée par un catalogue incomplet.

begin;

drop policy if exists csf_season_clubs_read on public.csf_season_clubs;
create policy csf_season_clubs_read on public.csf_season_clubs
  for select to anon, authenticated
  using (public.csf_season_is_public(season_id) or public.csf_can_manage_season(season_id));

create or replace function public.csf_admin_participations(p_season_id uuid)
returns table (
  participation_id uuid,
  member_id uuid,
  nickname text,
  community_code text,
  display_name text,
  status text,
  club_id uuid,
  club_name text,
  logo_path text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  return query
    select p.id,
           p.member_id,
           m.nickname,
           m.community_code,
           p.display_name,
           p.status,
           p.club_id,
           coalesce(c.name, p.club_name_snapshot),
           a.storage_path
    from public.csf_participations p
    join public.csf_members m on m.id = p.member_id
    left join public.csf_clubs c on c.id = p.club_id
    left join public.csf_participation_assets a on a.id = p.logo_asset_id
    where p.season_id = p_season_id
    order by m.nickname;
end;
$$;

revoke execute on function public.csf_admin_participations(uuid) from public, anon;
grant execute on function public.csf_admin_participations(uuid) to authenticated;

create or replace function public.csf_admin_season_clubs(p_season_id uuid)
returns table (
  club_id uuid,
  name text,
  short_name text,
  league_name text,
  logo_path text,
  authorized boolean,
  held_by uuid,
  held_by_nickname text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  return query
    select c.id,
           c.name,
           c.short_name,
           c.league_name,
           c.logo_path,
           exists (
             select 1 from public.csf_season_clubs sc
             where sc.season_id = p_season_id and sc.club_id = c.id and sc.active
           ),
           holder.participation_id,
           holder.nickname
    from public.csf_clubs c
    left join lateral (
      select p.id as participation_id, m.nickname
      from public.csf_participations p
      join public.csf_members m on m.id = p.member_id
      where p.season_id = p_season_id and p.club_id = c.id and p.status = 'active'
      limit 1
    ) holder on true
    where c.active
    order by c.name;
end;
$$;

revoke execute on function public.csf_admin_season_clubs(uuid) from public, anon;
grant execute on function public.csf_admin_season_clubs(uuid) to authenticated;

create or replace function public.csf_set_participation_club(
  p_participation_id uuid, p_club_id uuid, p_reason text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
  v_c public.csf_clubs;
  v_settings public.csf_season_registration_settings;
begin
  select * into v_p from public.csf_participations where id = p_participation_id for update;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_p.season_id);

  if p_club_id is null then
    update public.csf_participations
       set club_id = null,
           club_name_snapshot = null,
           club_short_name_snapshot = null,
           club_logo_path_snapshot = null,
           club_primary_color = null,
           club_secondary_color = null
     where id = p_participation_id;

    perform public.csf_log_audit('participation.club', 'csf_participations', p_participation_id::text,
      jsonb_build_object('club_id', v_p.club_id, 'club_name', v_p.club_name_snapshot),
      jsonb_build_object('club_id', null, 'club_name', null), p_reason);
    return;
  end if;

  select * into v_settings from public.csf_season_registration_settings where season_id = v_p.season_id;
  select * into v_c from public.csf_clubs where id = p_club_id and active;
  if v_c.id is null then
    raise exception 'CSFMMPH: club introuvable ou inactif.' using errcode = 'no_data_found';
  end if;

  if not exists (
    select 1 from public.csf_season_clubs
    where season_id = v_p.season_id and club_id = p_club_id and active
  ) then
    if exists (select 1 from public.csf_matches where season_id = v_p.season_id) then
      raise exception 'CSFMMPH: le calendrier est déjà généré ; ajoutez ce club aux clubs autorisés avant de l''affecter.'
        using errcode = 'check_violation';
    end if;
    insert into public.csf_season_clubs (season_id, club_id)
    values (v_p.season_id, p_club_id)
    on conflict (season_id, club_id) do update set active = true;
  end if;

  if not coalesce(v_settings.allow_duplicate_clubs, false) and exists (
    select 1 from public.csf_participations p
    where p.season_id = v_p.season_id and p.club_id = p_club_id
      and p.id <> v_p.id and p.status = 'active'
  ) then
    raise exception 'CSFMMPH: ce club est déjà attribué dans cette saison.' using errcode = 'unique_violation';
  end if;

  update public.csf_participations
     set club_id = v_c.id,
         club_name_snapshot = v_c.name,
         club_short_name_snapshot = v_c.short_name,
         club_logo_path_snapshot = v_c.logo_path,
         club_primary_color = v_c.primary_color,
         club_secondary_color = v_c.secondary_color
   where id = p_participation_id;

  perform public.csf_log_audit('participation.club', 'csf_participations', p_participation_id::text,
    jsonb_build_object('club_id', v_p.club_id, 'club_name', v_p.club_name_snapshot),
    jsonb_build_object('club_id', v_c.id, 'club_name', v_c.name), p_reason);
end;
$$;

grant execute on function public.csf_set_participation_club(uuid, uuid, text) to authenticated;

commit;

