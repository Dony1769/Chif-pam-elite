-- CSFMMPH — compétitions spéciales et sélections nationales.
--
-- 1. `csf_championships.category` range les compétitions en trois familles :
--    'main' (les championnats et la Ligue des Champions), 'special' (coupes
--    hors cycle) et 'world' (sélections nationales).
-- 2. `csf_clubs.kind` distingue un club d'une sélection nationale.
-- 3. Les six compétitions spéciales sont créées une fois, sans toucher aux
--    championnats existants. Elles n'ont aucune restriction de saison : un ADM
--    principal ouvre une édition quand il veut (voir /csfmmph/admin/specials).

begin;

-- 1. Familles de compétitions -------------------------------------------------

alter table public.csf_championships
  add column if not exists category text not null default 'main'
    check (category in ('main', 'special', 'world'));

create index if not exists csf_championships_category_idx
  on public.csf_championships (category, sort_order);

-- 2. Sélections nationales ----------------------------------------------------

alter table public.csf_clubs
  add column if not exists kind text not null default 'club'
    check (kind in ('club', 'nation'));

insert into public.csf_clubs (slug, name, short_name, country, league_name, kind, active)
values
  ('france', 'France', 'FRA', 'France', 'Sélections nationales', 'nation', true),
  ('espagne', 'Espagne', 'ESP', 'Espagne', 'Sélections nationales', 'nation', true),
  ('angleterre', 'Angleterre', 'ANG', 'Angleterre', 'Sélections nationales', 'nation', true),
  ('allemagne', 'Allemagne', 'ALL', 'Allemagne', 'Sélections nationales', 'nation', true),
  ('italie', 'Italie', 'ITA', 'Italie', 'Sélections nationales', 'nation', true),
  ('portugal', 'Portugal', 'POR', 'Portugal', 'Sélections nationales', 'nation', true),
  ('bresil', 'Brésil', 'BRE', 'Brésil', 'Sélections nationales', 'nation', true),
  ('argentine', 'Argentine', 'ARG', 'Argentine', 'Sélections nationales', 'nation', true),
  ('pays-bas', 'Pays-Bas', 'PBS', 'Pays-Bas', 'Sélections nationales', 'nation', true),
  ('belgique', 'Belgique', 'BEL', 'Belgique', 'Sélections nationales', 'nation', true),
  ('croatie', 'Croatie', 'CRO', 'Croatie', 'Sélections nationales', 'nation', true),
  ('uruguay', 'Uruguay', 'URU', 'Uruguay', 'Sélections nationales', 'nation', true),
  ('colombie', 'Colombie', 'COL', 'Colombie', 'Sélections nationales', 'nation', true),
  ('mexique', 'Mexique', 'MEX', 'Mexique', 'Sélections nationales', 'nation', true),
  ('etats-unis', 'États-Unis', 'USA', 'États-Unis', 'Sélections nationales', 'nation', true),
  ('canada', 'Canada', 'CAN', 'Canada', 'Sélections nationales', 'nation', true),
  ('maroc', 'Maroc', 'MAR', 'Maroc', 'Sélections nationales', 'nation', true),
  ('senegal', 'Sénégal', 'SEN', 'Sénégal', 'Sélections nationales', 'nation', true),
  ('cote-divoire', 'Côte d’Ivoire', 'CIV', 'Côte d’Ivoire', 'Sélections nationales', 'nation', true),
  ('nigeria', 'Nigeria', 'NGA', 'Nigeria', 'Sélections nationales', 'nation', true),
  ('cameroun', 'Cameroun', 'CMR', 'Cameroun', 'Sélections nationales', 'nation', true),
  ('ghana', 'Ghana', 'GHA', 'Ghana', 'Sélections nationales', 'nation', true),
  ('egypte', 'Égypte', 'EGY', 'Égypte', 'Sélections nationales', 'nation', true),
  ('algerie', 'Algérie', 'ALG', 'Algérie', 'Sélections nationales', 'nation', true),
  ('tunisie', 'Tunisie', 'TUN', 'Tunisie', 'Sélections nationales', 'nation', true),
  ('japon', 'Japon', 'JPN', 'Japon', 'Sélections nationales', 'nation', true),
  ('coree-du-sud', 'Corée du Sud', 'KOR', 'Corée du Sud', 'Sélections nationales', 'nation', true),
  ('australie', 'Australie', 'AUS', 'Australie', 'Sélections nationales', 'nation', true),
  ('arabie-saoudite', 'Arabie saoudite', 'KSA', 'Arabie saoudite', 'Sélections nationales', 'nation', true),
  ('haiti', 'Haïti', 'HAI', 'Haïti', 'Sélections nationales', 'nation', true),
  ('equateur', 'Équateur', 'EQU', 'Équateur', 'Sélections nationales', 'nation', true),
  ('perou', 'Pérou', 'PER', 'Pérou', 'Sélections nationales', 'nation', true)
on conflict (slug) do nothing;

-- 3. Les six compétitions spéciales ------------------------------------------

insert into public.csf_championships
  (slug, name, short_name, description, kind, category, tier, is_permanent, sort_order, status, rules)
values
  (
    'coupe-du-monde-csfmmph',
    'Coupe du Monde CSFMMPH',
    'Coupe du Monde',
    'Trente-deux sélections, huit groupes de quatre, puis un tableau à seize. Aucun match aller-retour.',
    'special', 'world', null, true, 10, 'upcoming',
    jsonb_build_object('capacity', 32, 'pool', 'nations', 'auto', false)
  ),
  (
    'ligue-des-nations-csfmmph',
    'Ligue des Nations CSFMMPH',
    'Ligue des Nations',
    'Six groupes de quatre en aller-retour : les deux premiers et les quatre meilleurs troisièmes filent en phase éliminatoire.',
    'special', 'world', null, true, 11, 'upcoming',
    jsonb_build_object('capacity', 24, 'pool', 'nations', 'auto', false)
  ),
  (
    'coupe-nouvelle-saison',
    'Coupe Nouvelle Saison',
    'Nouvelle Saison',
    'La coupe d’ouverture : groupes aller-retour puis tableau final, sur le modèle de la Ligue des Nations.',
    'cup', 'special', null, true, 20, 'upcoming',
    jsonb_build_object('capacity', 24, 'pool', 'clubs', 'auto', false)
  ),
  (
    'coupe-nouvel-an',
    'Coupe du Nouvel An',
    'Nouvel An',
    'La coupe de fin d’année se règle à la carte : nombre d’équipes, de groupes, de phases et matchs aller-retour.',
    'cup', 'special', null, true, 21, 'upcoming',
    jsonb_build_object('capacity', 16, 'pool', 'clubs', 'auto', false)
  ),
  (
    'week-end-challenge',
    'Week-end Challenge',
    'Week-end',
    'Le défi du week-end change de formule à chaque édition : l’ADM principal choisit le format à la réouverture.',
    'cup', 'special', null, true, 22, 'upcoming',
    jsonb_build_object('capacity', 8, 'pool', 'clubs', 'auto', false)
  ),
  (
    'supercoupe-csfmmph',
    'Supercoupe CSFMMPH',
    'Supercoupe',
    'Le champion de la Ligue des Champions et les cinq champions des ligues : deux groupes de trois, puis demi-finales.',
    'cup', 'special', null, true, 30, 'upcoming',
    jsonb_build_object('capacity', 6, 'pool', 'champions', 'auto', true)
  )
on conflict (slug) do nothing;

-- Les compétitions déjà présentes gardent la famille « principale ».
update public.csf_championships
   set category = 'main'
 where slug in (
   'csfmmph-premier-league', 'csfmmph-la-liga', 'csfmmph-serie-a',
   'csfmmph-bundesliga', 'csfmmph-ligue-1', 'csfmmph-ligue-des-champions',
   'barrage-ligue-des-champions'
 );

commit;
