-- CSFMMPH — réparation du catalogue de clubs.
--
-- Deux causes possibles d'une saison ouverte sans club :
--   1. le catalogue européen n'a jamais été créé, parce que les championnats
--      n'existaient pas encore quand la migration du catalogue a tourné ;
--   2. `league_name` garde un ancien nom de championnat après un renommage.
--
-- Cette migration recrée le catalogue (idempotent), réaligne `league_name`
-- sur le nom actuel du championnat, puis remplit toutes les saisons ouvertes.

begin;

-- 1. Catalogue européen, quel que soit le moment de création des championnats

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

-- 2. `league_name` suit le nom actuel du championnat (renommage, préfixe)

with championship_key as (
  select c.id,
         c.name,
         lower(regexp_replace(regexp_replace(c.name, 'csfmmph', '', 'gi'), '[^a-zA-Z0-9]', '', 'g')) as key
    from public.csf_championships c
),
club_key as (
  select cl.id,
         lower(regexp_replace(regexp_replace(cl.league_name, 'csfmmph', '', 'gi'), '[^a-zA-Z0-9]', '', 'g')) as key
    from public.csf_clubs cl
   where cl.league_name is not null
)
update public.csf_clubs cl
   set league_name = ck.name
  from club_key k
  join championship_key ck on ck.key = k.key
 where cl.id = k.id
   and cl.league_name is distinct from ck.name;

-- 3. Toute saison ouverte reçoit son catalogue

do $$
declare
  v_season uuid;
  v_total int := 0;
begin
  for v_season in
    select s.id
      from public.csf_seasons s
     where s.status <> 'archived'
       and not exists (
         select 1 from public.csf_season_clubs sc
         where sc.season_id = s.id and sc.active
       )
  loop
    v_total := v_total + public.csf_seed_season_clubs(v_season);
  end loop;
  perform public.csf_log_audit('season.clubs.repair', 'csf_seasons', null, null,
    jsonb_build_object('clubs', v_total));
end $$;

commit;
