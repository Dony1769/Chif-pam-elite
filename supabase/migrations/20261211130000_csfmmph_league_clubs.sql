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
