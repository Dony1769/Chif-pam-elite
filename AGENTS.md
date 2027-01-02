<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# CSFMMPH — troisième plateforme

- Entrée : `/csfmmph`, plus une troisième carte dans `src/app/page.tsx` (portail).
- Authentification indépendante de ChifPam (Option A : même projet Supabase, données strictement séparées).
  Le routeur d'inscription est dans `supabase/migrations/20261210120500_csfmmph_auth_router.sql` :
  chaque trigger ChifPam est conservé et exclu des comptes `app = "csfmmph"` via `WHEN`.
  La production porte **trois** déclencheurs ChifPam sur `auth.users` (la branche de
  prévisualisation en signalait quatre) ; la migration les cloisonne tous et sauvegarde
  chaque définition dans `csf_auth_trigger_backup`. Le préflight exige au moins un
  déclencheur ligne `INSERT`/`UPDATE`, pas exactement un.
- `noindex, nofollow` sur toutes les pages CSFMMPH au lancement, et `Disallow: /csfmmph` dans `robots.ts`.
- Runbook : `supabase/CSFMMPH_DEPLOY.md`. Ne pas appliquer les migrations en production sans validation.
- Contrôle des signatures RPC : `python3 scripts/csfmmph-check-rpc-signatures.py`
  (PostgREST résout une fonction par le nom de ses arguments ; une clé inconnue
  renvoie « Could not find the function … in the schema cache »).
- Tests moteurs : `npm run test -- src/lib/csfmmph/tests/unit`.
- Tests SQL : `psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_functional.sql` (base complète),
  `psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_admin_hierarchy.sql` (hiérarchie, rejouable) et
  `psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_auto_lifecycle.sql` (cycle automatique, base neuve).
- Vérification locale complète : `scripts/csfmmph-verify-local.sh` (base jetable + shim
  `supabase/scripts/local_shim.sql`, rejoue toutes les migrations puis les tests).
- Vérification locale complète des migrations : PostgreSQL 17 + shim `auth.users`/`auth.uid()`/`storage` ; appliquer les migrations dans l'ordre et garder un trigger d'inscription unique sur `auth.users` pour le routeur d'auth.
- Cycle de saison : `src/lib/csfmmph/cycle.ts`, `src/server/csfmmph/auto-season.ts` + `src/app/csfmmph/competition-actions.ts`.
  Le cycle s'appuie sur `csf_create_format`, `csf_create_season_v2` (qui clôture la saison précédente),
  `csf_set_participants`, `csf_replace_fixtures`, `csf_auto_close_if_complete` et `csf_replace_participant`.
- Détection sans drapeau : les championnats `kind = 'league'` sont principaux ; la compétition dont le nom contient `Champions` reçoit les qualifiés. Ne pas réintroduire de colonnes `is_main` / `is_champions_league`.
- Parcours de candidature : `/csfmmph/competitions` liste les championnats ouverts ; le formulaire vit sur `/csfmmph/competitions/[seasonId]`. Une compétition dont le nom contient `Champion(s)` n'accepte aucune candidature (garde SQL `20261211120000` + `isChampionsLeague` de `cycle.ts`).
- Les vues joueur affichent le club réel (`csf_participations.club_name_snapshot`) sous le nickname, jamais à la place.
- Un club n'appartient qu'à un seul joueur par saison (`allow_duplicate_clubs = false`). `csf_season_available_clubs`
  expose les clubs libres ; `csf_submit_application` refuse un club déjà réservé (verrou consultatif par saison + club).
- Pas de page « Classements » séparée : le classement et tous les matchs générés vivent sur
  `/csfmmph/championships/[slug]` (saison active), la page saison restant la vue détaillée.

## Direction visuelle v2 « Night Stadium »

- La couche de refonte est en fin de `src/app/csfmmph/csfmmph.css` : tokens v2, primitives surchargées
  (`.csf-card`, `.csf-btn`, `.csf-hero`, `.csf-page-hero`, `.csf-std`) et composants premium
  (`.csf-cinema`, `.csf-deck`, `.csf-msc`, `.csf-pcard`, `.csf-tcard`, `.csf-podium`, `.csf-kpi`).
  Elle surcharge volontairement la v1 pour que toutes les routes héritent sans réécriture.
- Accent par compétition : `data-accent="champions|premier|liga|seriea|bundesliga|ligue1|gold"`
  posé sur un conteneur ; `competitionAccent()` (`src/lib/csfmmph/identity.ts`) le déduit du nom/slug.
- Composants : `src/components/csfmmph/premium/` (`CompetitionDeck` client GSAP + `cards.tsx` serveur :
  `MatchScoreCard`, `PlayerCard`, `Podium`, `TrophyCard`, `RecordCard`).
- Cartes dédiées : `.csf-record` (livre des records), `.csf-hof` (plaques Hall of Fame),
  `.csf-admin-toolbar` (filtres collants de la file de validation).
- L'annuaire agrège les stats de tous les players en deux requêtes (participations puis stats), jamais en N+1.
- GSAP n'est utilisé que par `CompetitionDeck` (ouverture de carte + stagger), avec `gsap.context()`
  et `ctx.revert()` au démontage. Reveals/compteurs/parallaxe restent en IntersectionObserver
  (`CsfMotionRuntime`). Le reste est en CSS transitions.
- `prefers-reduced-motion`, `hover: none` et `max-width: 860px` désactivent le deck animé
  (il devient une pile statique lisible) et allègent les flous/ombres.
- L'admin est en `data-density="compact"` : animations décoratives coupées, densité augmentée.

## Page de championnat (vue SofaScore)

- `src/app/csfmmph/championships/[slug]/page.tsx` ne fait que charger la donnée puis monter
  `ChampionshipExperience` (client) : héros, sélecteur de saison, onglets `?tab=vue|classement|matchs|stats`.
- La logique pure vit dans `src/lib/csfmmph/championship-view.ts` (agrégats, formes, zones, journées,
  `filterMatches`) et les onglets dans `src/lib/csfmmph/championship-tabs.ts` — jamais dans un fichier
  `'use client'` : un helper exporté d'un composant client ne peut pas être appelé côté serveur.
- Le loader `src/server/csfmmph/championship.ts` est mémoïsé avec `cache()` (métadonnées + page).
- Styles dédiés dans `championship.css` (`.csf-ch-*`, `.csf-cl-*`), pas dans `csfmmph.css`.
  Ce fichier est importé par le **layout** CSFMMPH, pas par la seule page de championnat :
  `Lineup` (terrain) et `ShareImage` (bouton + dialogue) sont aussi montés sur
  `/csfmmph/onze-de-la-saison` et `/csfmmph/ballon-dor`, qui héritaient sinon d'un bloc nu.
- Les chiffres (scores, points, KPI) utilisent `--csf-body` : le zéro de Hubot Sans se lit comme un 9.
- Forme affichée en `V/N/D`, comme les colonnes du classement.

### Zones du classement

- `applyLeagueZones` complète les règles SQL : 1er = `champion` (or), 2e à 4e = `direct` (vert,
  qualification Ligue des Champions), 5e = `playoff` (bleu, barrage). Une compétition continentale
  (`competitionAccent === 'champions'`) n'a pas de zone par défaut : seules ses règles SQL comptent.
- La légende colore ses points via `.csf-ch-legend__item.is-<type>` : le parent n'est pas `.csf-ch-zone`.

### Journées et saisie de résultat

- Les pastilles `J1..Jn` vivent dans `ChampionshipExperience` (`.csf-ch-matchdays`), sous les onglets
  et seulement sur l'onglet Matchs ; l'état `matchday` est passé à `MatchesPanel`.
- Les tirs au but sont facultatifs : deux cases vides signifient « il n'y en a pas eu ». Le garde
  SQL n'en exige que sur un score nul en phase éliminatoire, et les refuse sur un score non nul.
- Les statistiques avancées se lisent `[domicile] [libellé] [extérieur]` (`.csf-ch-dialog__advanced-grid`) :
  un libellé au milieu, entre les deux cases, jamais au-dessus.
- `MatchList` ouvre `ResultDialog` (superposition) pour les admins : la server action
  `saveMatchResultAction` (`championships/[slug]/result-actions.ts`) vérifie
  `canManageChampionship`, puis `csf_submit_result_v2` + `csf_validate_result_v2` sur un match neuf,
  ou `csf_correct_result_v2` (avec motif) sur un résultat validé.
- Le dialogue est monté dans un portail (`document.body`) : un ancêtre avec `transform` animé
  capture `position: fixed` et la carte se retrouve hors écran.

### Partage d'une journée en image

- Bouton « Partager Journée N en image » sous chaque journée de l'onglet Matchs, réservé à qui gère le
  championnat (`canManage`) : `MatchdayShare` (client) ouvre un dialogue sur un PNG déjà rendu.
- Le PNG vient de `/api/csfmmph/matchday-card?slug=&season=&matchday=` (`next/og` + `MatchdayCard.tsx`) :
  aucune capture d'écran, aucun html2canvas. La route lit la journée via `loadMatchdayMatches`
  (données publiques, pas de session) et répond `noindex`.
- `src/lib/csfmmph/matchday-card.ts` met en forme les lignes (score, ton, vainqueur, coup d'envoi) et
  porte la palette par accent : une seule source, testée.
- Le dialogue propose Partager (Web Share API avec fichier), Télécharger, Copier l'image et Copier le
  lien ; sans `navigator.canShare`, Partager retombe sur le téléchargement.
- Un match sans score affiche « VS » ; un score ouvert reste lisible avec le statut « En cours ».
- Les écussons viennent de `csf_participation_assets` via `csfPublicUrl`, mais sont téléchargés par
  `src/server/csfmmph/card-logos.ts` puis passés en data URI : Satori échoue sur une image distante
  injoignable. Un logo absent laisse un cercle d'initiales, jamais une carte en erreur.
- Le pied de carte affiche `SITE_URL` (`www.chifpam.com/csfmmph`) : jamais un domaine `*.vercel.app`.

### Partage en image

- `MatchdayShare` (journée) et `StandingsShare` (classement complet) s'appuient sur `ShareImage`
  (bouton + dialogue + aperçu) ; le PNG vient de `next/og` via `/api/csfmmph/matchday-card` et
  `/api/csfmmph/standings-card`.
- La carte de classement a trois formes (`standingsCardVariant`) : `groups` pour une phase de
  groupes, `bracket` dès qu'un match à élimination directe existe, `table` sinon. `?view=` la force
  depuis le bouton, qui partage ce que montre son onglet : « Partager les groupes en image » sur
  l'onglet Groupes, « Partager le tableau final en image » sous le tableau (onglet Matchs).
- Les poules reprennent la page : une carte par groupe (étoile dorée, `#` / Player / J / Diff / Pts),
  or plein = qualifié direct, or pointillé = repêché, ligne grisée = éliminé.
- Le tableau final est en paysage (1600 px) : une colonne par tour, et chaque place occupe la
  hauteur de deux places du tour précédent (`bracketSlotHeight`) pour que les colonnes se répondent.
  Le score affiché est le cumul quand la confrontation se joue en deux manches, sinon le score du
  match ; les tirs au but suivent le score qui les a décidés.
- La géométrie est partagée (`CARD_LAYOUT`, `GROUP_CARD_LAYOUT`, `BRACKET_LAYOUT`,
  `groupCardHeight`, `groupsCardHeight`, `bracketCardHeight`) : le calcul de hauteur et le rendu
  lisent les mêmes constantes, donc une carte ne peut pas être coupée par un écart de mise en page.
- Satori n'a pas le glyphe ★ dans sa police par défaut : l'étoile des poules est un SVG.
- Le fond de carte superpose deux `linear-gradient` dont un opaque : sans la couche opaque, le haut
  du PNG restait translucide et le titre se perdait sur le halo d'accent.
- Les écussons sont incrustés en data URI (`inlineImageUrls`, 96 px via sharp) : une image
  distante injoignable fait échouer tout le rendu Satori, pas seulement l'écusson.
- La carte de classement grandit avec l'effectif (`standingsCardHeight`) : un championnat à 24
  joueurs tient sans coupe, et la légende des zones raccourcit « Qualification · … ».
- La carte de journée, elle, garde le format story 1080×1350 : c'est la **densité** qui change
  (`matchdayCardDensity`). Une journée de Ligue des Champions compte douze matchs ; au-delà de six,
  les tailles descendent par palier (titre, écussons, textes, interlignes). Le pied de carte est en
  `flexShrink: 0` et la liste remplit l'espace : le lien et le logo ne recouvrent jamais une
  rencontre. `matchdayCardListHeight` / `matchdayCardListBudget` bornent le calcul, testé jusqu'à
  16 lignes.
- `ShareLinks` (partage de lien) rend son panneau dans un portail, positionné en `fixed` par
  `sharePanelBox` (`share.ts`) : dans le flux, les héros `.csf-cinema` et `.csf-ch-hero` en
  `overflow: hidden` le rognaient. Sous 640 px, il devient une feuille collée en bas.

### Onze type

- `LineupBoard` (client) porte l'en-tête « Note de la journée N » et son sélecteur : par défaut la
  journée en cours (`lineupMatchday`), plus chaque journée terminée (`finishedMatchdays`).
  `buildLineupForMatchday` rejoue une journée donnée, `buildMatchdayLineup` reste la journée courante.
- `buildLineup` place 11 joueurs en 4-3-3 : gardien = le moins de buts encaissés, attaquants = buteurs,
  milieux/défenseurs = régularité. Les joueurs sans match jouent en dernier ; les postes libres
  restent visibles pour que la composition reste lisible à effectif réduit.

## Latence, session et incidents

- `getCsfSession` est mémoïsé par requête (`cache()` de React) : le layout, la page et les actions
  l'appellent tous, et chaque appel coûte trois allers-retours (auth, membre, délégations). Sans ce
  cache, un rendu en déclenchait des dizaines et dépassait le temps limite de la fonction Vercel,
  ce qui produisait une page d'incident dont la référence (digest) ne dit rien.
- Une coupure Supabase renvoie `null` au lieu de lever : les routes publiques se rendent en anonyme,
  les routes privées renvoient vers la connexion.
- `export const maxDuration = 30` dans `src/app/csfmmph/layout.tsx` : un rendu authentifié ne doit
  plus être tué à 10 s.
- `CompetitionDeck` ne précharge pas ses liens (`prefetch={false}`) : chaque championnat est un
  rendu d'une vingtaine de requêtes, sept préchargements saturaient l'authentification.
- Les erreurs de rendu sont tracées dans `csf_incidents` (`recordCsfIncident`, service role only,
  aucune politique RLS) : la page d'incident n'expose qu'un digest, la table garde le message réel.
- `loadChampionshipPage` journalise puis relance ; la page de championnat rend `ServiceMoment`
  (« Réessayer ») au lieu de tomber sur la page d'incident.
- Les pages qui réunissent plusieurs championnats (`/csfmmph/onze-de-la-saison`, nommés du
  Ballon d'Or) chargent les ligues avec `Promise.all` : en série, cinq chargements d'une vingtaine
  de requêtes chacun donnaient 8,8 s en production, à deux secondes du temps limite.
- Un fichier `'use server'` ne peut exporter **que des fonctions asynchrones**. Une constante
  exportée (ex. `STATS_KEYS`) ne casse pas le build : Next.js lève à l'appel et **toutes** les
  actions du fichier répondent 500 sans s'exécuter (saisie de résultat muette pendant des jours).
  Les constantes partagées vivent dans `src/lib/csfmmph/match-stats.ts` ; le test
  `tests/unit/server-actions.test.ts` interdit toute autre exportation.
- Un déploiement pendant qu'une page est ouverte périme les identifiants d'action serveur : le
  formulaire échoue sans requête. `ResultDialog` intercepte et recharge la page, `ActionForm`
  affiche « Action impossible ». La frontière d'erreur propose « Recharger la page » (un `reset()`
  rejoue le rendu avec le paquet périmé).
- Vérifier les incidents : `select created_at, scope, message, stack from csf_incidents order by created_at desc;`
  (service role). La page d'incident n'expose qu'un digest ; le message réel est ici.

## Codes HTTP et streaming

- Avec `loading.tsx`, la réponse est streamée : un `notFound()` tardif rend la page 404 avec un code 200.
- `src/proxy.ts` vérifie donc l'existence du slug (`/csfmmph/championships/:slug[/history]`) via un
  `fetch` REST mémoïsé 60 s, et réécrit vers `/csfmmph/championnat-introuvable` avec `status: 404`.

## Palmarès historique

- La communauté précède la plateforme : `csf_legacy_honours` porte les titres sans saison
  (`member_id`, `championship_id`, `trophy_id`, `titles_count`, `period_label`, `note`).
- Seuls les ADM principaux écrivent, via `csf_set_legacy_honour` (upsert sur membre + championnat +
  distinction) et `csf_remove_legacy_honour` ; chaque appel écrit dans `csf_audit_logs`.
- Les titres s'accumulent : une nouvelle victoire sur la même distinction **additionne**
  `titles_count` (plafond 99), elle ne remplace jamais la précédente. `p_mode = 'set'` n'existe
  que pour corriger une saisie. Migration : `20261226120000_csfmmph_legacy_honour_accumulate.sql`.
- Lecture publique (`select` pour `anon`), aucune politique d'écriture : la table ne s'écrit que par RPC.
- La migration amorce `csf_ensure_trophy_catalog()` et ajoute `mvp` / `revelation` : sans catalogue,
  aucun titre ne serait saisissable avant la première clôture de saison.
- Affichage : profil du player (section « Titres historiques », comptés dans les KPI Titres/Finales),
  page Palmarès et API publique. Saisie : `/csfmmph/admin/palmares` (entrée « Palmarès » de l'admin).
- Les relations PostgREST sont aliasées via `LEGACY_HONOUR_SELECT[_WITH_MEMBER]` (`trophy:`,
  `championship:`, `member:`) : sans alias, les libellés retombent sur « Distinction » / « CSFMMPH »
  et les titres historiques ne sont pas comptés.
- Rendu : plus de liste séparée des titres historiques, ils sont fondus dans le registre du
  palmarès. `groupLegacyHonours` reste le groupement par championnat (une ligne par membre +
  championnat, distinctions en pastilles `×N`).
  L'annuaire `/csfmmph/players` reste volontairement nu : avatar, pseudonyme, code, clic vers le profil.
- Administration du palmarès (`/csfmmph/admin/palmares`) : **une fiche par player**, plus un tableau
  d'une ligne par saisie. La logique pure vit dans `src/lib/csfmmph/legacy-honours-admin.ts`
  (`buildHonourCards`, `filterHonourCards`, `sortHonourCards`, `honourTotals`, `nextTitlesCount`,
  testés) et l'écran dans `src/components/csfmmph/admin/LegacyHonoursAdmin.tsx`. La saisie est
  repliée en haut de page (le bandeau affiche le total), la liste garde la recherche, le filtre par
  championnat et le tri ; chaque titre ouvert porte « +1 », « Corriger » et « Supprimer ».
  `?member=<id>` (lien depuis un profil) ouvre la saisie sur ce player et retire la query de l'URL
  pour que les actions suivantes rafraîchissent la page sur place (`router.refresh`), sans refermer
  la fiche. Ne pas revenir à un tableau plat : c'est ce qui obligeait à défiler pour chaque titre.
- Profil du player : la vitrine (`TrophyCabinet` + `buildCabinet`) regroupe titres officiels et
  titres historiques par championnat. Chaque championnat a son trophée (`trophyDesign`) : silhouette
  selon le format (grandes oreilles, globe, bouclier, coupe) et métal propre au championnat.
  Aucun trophée ne tourne ; seuls le halo du socle et l'apparition en cascade bougent.
- Carte de légende du profil : `PlayerCardShare` ouvre `ShareImage` sur
  `/api/csfmmph/player-card?code=<code>`. Le PNG est rendu par `next/og` (`PlayerCard.tsx`),
  avec le trophée, l'écusson, l'avatar et les distinctions du player. Les données sont préparées
  par `buildPlayerCardData` (`src/lib/csfmmph/player-card.ts`, testé) et chargées sans session par
  `src/server/csfmmph/player-card.ts`. Le bandeau « Carte de légende » n'apparaît que si le player
  a un palmarès ; son balayage doré et la couronne respectent `prefers-reduced-motion`.
  L'avatar et l'écusson sont inlinés en data URI : Satori ne doit jamais recevoir une image distante.
- Page Palmarès : `buildRegistry` (`palmares-registry.ts`) fusionne titres officiels et titres
  historiques en **une carte par player** (tous ses championnats à l'intérieur). Recherche
  insensible aux accents/casse (nom ou code) et tris `REGISTRY_SORTS` (titres décroissant par
  défaut, croissant, A→Z, Z→A, derniers décorés). La galerie « derniers titres » a été remplacée
  par ce registre ; `PalmaresRegistry` est un composant client, le reste de la page reste serveur.
- Test SQL : `psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_legacy_honours.sql`.

## Distinctions d'édition (Soulier d'Or et meilleure défense)

- Migration `20270110090000_csfmmph_edition_honours.sql`. Trois tables :
  `csf_edition_awards` (une ligne par édition + trophée + membre, avec `value` et `details`),
  `csf_edition_award_ceremonies` (l'édition dont la cérémonie est publiée) et
  `csf_edition_awards_seen` (qui a déjà vu la sienne). Lecture publique, écriture par RPC seulement.
- `csf_award_edition_honours(edition)` recalcule les statistiques de chaque saison de l'édition
  puis grave les deux distinctions CSFMMPH :
  - `golden_boot` : total de buts **toutes compétitions de l'édition** (ligue, Ligue des Champions,
    coupes), `details` portant `goals`, `matches`, `competitions`, `perMatch` ;
  - `best_defence_global` : buts encaissés par match, au moins trois rencontres.
  Les distinctions par championnat (`top_scorer` / `best_defense`) restent posées par
  `csf_award_season_trophies` à la clôture de chaque saison ; cette RPC les relit pour les agrégats.
  Idempotent (`on conflict (edition_no, trophy_id, member_id) do update`) ; la cérémonie n'est
  publiée qu'une fois et les notifications ne sont pas réémises.
- Appelée à la clôture d'une saison (`csf_auto_close_if_complete` via `auto-close.ts` →
  `awardEditionHonoursForSeason`, service role) et à la création de l'édition suivante
  (`competition-actions.ts`), jamais depuis le navigateur.
- Le Week-end Challenge garde sa propre édition (`edition_no = '1'`). `csf_member_honours` inclut
  donc sa saison pour l'édition principale, dans la fenêtre de création de cette édition : sans
  cela, le titre gagné n'était ni dans le profil ni dans le palmarès du Ballon d'Or.
- La Coupe du Nouvel An suit le même régime que le Week-end Challenge : elle garde sa propre
  numérotation, est rattachée à l'édition principale par la même fenêtre temporelle
  (`csf_member_honours`, `csf_award_edition_honours`, `csf_ballon_dor_ranking` via la CTE
  `special_season`), et sa performance Ballon d'Or vaut **0,50** (0,45 pour le Week-end). Sa note
  reste une coupe à **0,5**. Toutes les éditions de la saison créées dans la fenêtre **cumulent**
  (archivées comprises) : ouvrir une nouvelle édition — ou y saisir un premier résultat — n'efface
  pas la campagne déjà jouée. Côté nomination, `computeNominees` rejoue chaque édition de ces
  tournois (`SPECIAL_ACCUMULATED_SLUGS`, `loadSpecialSeasonMatches`) ; côté SQL, la CTE
  `special_season` remplace `rolling_season` et ne retient plus « la plus récente ».
  Migrations : `20270115090000_csfmmph_new_year_cup_scope.sql`,
  `20270117090000_csfmmph_ballon_dor_special_accumulate.sql`.
- `csf_edition_awards_spotlight(membre)` (service role) renvoie la cérémonie non vue : distinctions
  d'édition + trophées officiels de l'édition. `csf_edition_awards_mark_seen(edition)` la referme.
  `EditionAwardsSpotlight` est monté dans le layout CSFMMPH ; la superposition n'a ni croix ni
  fermeture au fond, on en sort par « Continuer », et elle cède la priorité au Ballon d'Or.
- `csf_member_honours(membre[], edition)` agrège pour le Ballon d'Or (nomination et volet du nommé) :
  `goldenBoots`, `bestDefences`, `leagueTopScorers`, `leagueBestDefences`, `titles`, `cups`,
  `ballonDor`, `mvp`, `revelation`, `runnerUps`, `thirdPlaces`, plus les totaux carrière
  (`careerTitles`, `careerHonours`). Le profil et la vitrine lisent directement les tables.
- Palmarès de nomination au Ballon d'Or (`honoursScore`, `src/lib/csfmmph/honours.ts`) : Soulier
  d'Or 30, meilleure défense CSFMMPH 20, meilleur buteur de ligue 12, meilleure défense de ligue
  10, titre 10, coupe 8, MVP 5, révélation 5, plafond 100. Il pèse **15 %** de la valeur de
  nomination (45 % note, 40 % performance), ce n'est plus un bonus additif. Le volet d'un nommé
  affiche son palmarès et sa note sur 100.
- Affichage : page Palmarès (`csf_edition_awards` fondue dans le registre), vitrine du profil et
  tableau de bord (armoire « CSFMMPH »), cérémonie de saison
  (`/csfmmph/seasons/[id]/ceremony`), volet d'un nommé du Ballon d'Or (chips + note sur 100), API publique.
  `TrophyGlyph` dessine Soulier d'Or, bouclier, couronne, ballon, étoile, coupe et globe.
- Tests : `supabase/tests/csfmmph_edition_honours.sql` (agrégation inter-compétitions, idempotence,
  spotlight) et `src/lib/csfmmph/tests/unit/honours.test.ts`.

## Ligue des Champions

- Format : 24 players (les 4 premiers des 5 championnats + 4 barragistes), 6 groupes de 4
  en aller-retour, les 2 premiers de chaque groupe et les 4 meilleurs troisièmes
  rejoignent les huitièmes (16 équipes).
- Plan : `championsLeaguePlan()` (`src/lib/csfmmph/cycle.ts`), phase de groupes avec
  `qualifiers_per_group: 2` et `best_thirds: 4`, puis phase finale `knockout`.
- Composition des groupes : les entrées de phase enregistrées (`csf_phase_entries.group_code`,
  `seed`) font foi. `launchGroupPhase` les relit via `storedBuckets` et construit le calendrier
  avec `groupStageFromBuckets` (`fixtures.ts`) ; le tirage en serpentin ne sert qu'en l'absence
  de composition. Une édition peut donc être ouverte « par force » : participants, clubs,
  groupes puis entrées posés en base, le calendrier se génère sans passer par les inscriptions.
- Première édition d'une communauté : elle peut être composée à la main (24 players choisis,
  groupes A–F) au lieu d'attendre les qualifiés. La règle des qualifiés ne reprend qu'à l'édition
  suivante.
- Onglet de classement : pour une compétition `champions`, `championshipTabs()` le renomme
  « Groupes » et `StandingsPanel` affiche les cartes de poule (`ChampionsGroups`) au lieu du
  tableau cumulé des 24 players.
- Les groupes se lancent seuls à 24 participants (`launchGroupPhase` dans
  `src/server/csfmmph/auto-season.ts`) via `csf_set_phase_groups`,
  `csf_set_phase_entries`, `csf_generate_phase_fixtures`.
- Le tableau des huitièmes se génère avec `groupKnockoutFixtures` (repêchage inclus)
  puis `csf_add_knockout_fixtures`, qui rattache les matchs à la phase finale.
- Design dédié : `data-motion="champions"` sur `.csf-ch` (aurore, titre doré,
  anneau orbital, groupes en cascade) dans `championship.css`.
- Phase finale : `ChampionsBracket` (onglet Matches) affiche une colonne par tour,
  des huitièmes vers la finale ; `bracketRounds()` (lib) ordonne les colonnes par
  slot décroissant. Apparition en cascade par colonne (`--c`) puis par carte (`--i`).
- Onglet Matches LdC : séparateurs de journée dorés, scores validés lumineux
  (`is-validated` sur `.csf-ch-match`).
- Classements : la ligne du champion (zone `champion`) reçoit `is-champion-row`,
  une couronne et un halo doré, dans tous les championnats.
- Les colonnes du tableau final sont reliées par des équerres dorées
  (`::after` sur les affiches impaires des colonnes 2+).

## Notes de match et onzes

- `csf_match_stats` (une ligne par match) porte six relevés par camp : tirs, tirs cadrés,
  possession, précision des passes, fautes, hors-jeu. Saisie par `csf_set_match_stats`,
  retrait par `csf_clear_match_stats` (ADM du championnat), lecture publique, aucune
  politique d'écriture. La possession doit totaliser 100 % et les tirs cadrés ne peuvent
  pas dépasser les tirs (contrôles SQL, pas seulement côté formulaire).
- Le dialogue de résultat expose ces relevés dans un bloc `<details>` « Avancé » : tout est
  facultatif, un formulaire vidé retire les relevés.
- `src/lib/csfmmph/ratings.ts` porte le barème : résultat 40 %, tirs/possession/passes/
  défense/discipline pour le reste. Une statistique absente prend la valeur neutre du
  championnat, donc un club sans relevés n'est ni récompensé ni puni.
- La note de saison est une moyenne **pondérée** par compétition (`ranking-scope.ts`) puis
  **réduite vers 6,0** tant que l'échantillon est petit (`RATING_SHRINKAGE_K` et
  `RATING_TARGET`) : un player à un match ne devance pas une saison complète. `rawAverage`
  garde la moyenne brute pour les explications et les tests.
- `performanceParts` / `performanceScore` : résultat 45 %, attaque 30 %, défense 25 %,
  volume de matchs 25 % du total. La nomination du Ballon d'Or et le classement SQL
  `csf_ballon_dor_ranking` lisent la même formule (migration `20270111090000`).
- Score de poste (`roleScores`) : `axe du poste + note × 1,2`. La note pèse devant le profil —
  un 6,6 équilibré devance un 6,0 taillé pour le poste — et le profil départage à note proche.
  Le poids de la note est le même dans les quatre postes : le poste naturel d'un joueur ne
  change pas quand on retouche ce coefficient.
- `src/lib/csfmmph/lineup.ts` construit le 4-3-3 **sur les notes** par appariement stable :
  chaque joueur propose son meilleur poste, un poste garde le meilleur score, et un joueur
  écarté glisse à son poste suivant jusqu'à trouver une place. Un joueur ne perd donc sa
  place que devant un concurrent mieux noté à ce poste ; à score égal, le spécialiste passe
  devant un joueur replacé. Une ligue à dix peut doubler son meilleur player dans son onze de
  journée ou son onze de saison ; l'onze **officiel** de la saison (`/csfmmph/onze-de-la-saison`)
  ne duplique jamais un joueur.
- L'onze de la journée (`LineupBoard`) et l'onglet « Onze de la saison » utilisent les notes ;
  `/csfmmph/onze-de-la-saison` réunit tout championnat lancé dans un seul onze.

## Ballon d'Or

- `csf_ballon_dor_editions` (une édition par saison), `csf_ballon_dor_candidates` (dix nommés
  figés à l'ouverture) et `csf_ballon_dor_votes` (un bulletin de dix rangs par électeur).
- Pondérations figées au vote : player 1,00 · ADM 1,40 · ADM principal 1,70
  (`csf_ballot_weight`). Une promotion ultérieure ne réécrit pas un bulletin passé.
- Scrutin secret : la RLS ne laisse lire que son propre bulletin ; les agrégats sortent par
  `csf_ballon_dor_tally`. Auto-vote refusé, chaque nommé une seule fois par bulletin.
- Cycle : `csf_open_ballon_dor` (principal, 10 nommés, 7 jours) → bulletins →
  `csf_close_ballon_dor` → `csf_publish_ballon_dor` (trophée `ballon_dor`, événement de
  carrière, notification, push et intronisation automatique au Hall of Fame).
- Les nommés sont calculés côté serveur (`loadNominees` dans `src/server/csfmmph/ballon-dor.ts`),
  jamais reçus du formulaire.
- Pages : `/csfmmph/ballon-dor` (nommés, bulletin, dépouillement, historique) et
  `/csfmmph/admin/ballon-dor` (secours manuel uniquement).

- Page publique : deux onglets (`BallonDorBoards`, client) — « Classement Ballon d’Or » et
  « Meilleures notes ». Le premier classe les prétendants par valeur de nomination
  (`45 % note · 40 % performance · 15 % palmarès`) et bascule sur le score officiel dès qu’un
  dépouillement existe ; le second garde le classement brut des notes (`LiveTopRatings`).
  `?tab=notes` ouvre directement les notes. Les lignes sont construites par
  `buildContenderRows` / `buildOfficialRows` (`ballon-dor-boards.ts`, testés).
  Un titre pèse donc dans le premier onglet, jamais dans la note des matchs du second.
- Le classement des notes porte sur **tous les players notés** (`loadNominees().allCandidates`),
  pas sur les 20 nommés : `ratingRows(allCandidates, 20)`. Le construire depuis `candidates`
  (les nommés, triés par valeur) afficherait 6,00 en cachant 6,10. Même pool pour l'entrée
  `variant=ballon` de `/api/csfmmph/rating-moves` et pour l'image top 20
  (`/api/csfmmph/top-players-card`). Le top 10 de `/csfmmph/onze-de-la-saison` trie aussi avant
  de couper (`ratingRows(candidates, 10)`), jamais `candidates.slice(0, 10)` : à note égale, le
  découpage avant tri écarte le joueur avec le plus de matchs.

- Palmarès : `careerTitles` / `careerHonours` ne comptent que les titres et distinctions gagnés
  **pendant le site** ; `legacyTitles` / `legacyHonours` portent les titres antérieurs. Le volet
  d’un nommé affiche les deux séparément (« Pendant le site » / « Avant le site ») : ne jamais
  les additionner dans un même total.
- `golden_boot` (Soulier d’Or CSFMMPH) et `best_defence_global` ne sont gravés que pour une
  édition contenant un championnat `category = 'main'`, et seulement quand tous ses championnats
  principaux **qui comptent des players** ont terminé leurs matchs (un barrage vide ne bloque
  pas). Le total additionne toutes les compétitions jouées pendant la saison, Week-end Challenge
  compris. Une édition spéciale (Week-end Challenge) ne reçoit que ses trophées de saison
  (`top_scorer`, `best_defense`, etc.), jamais les distinctions mondiales.
  Migrations : `20270114090000_csfmmph_honours_scope.sql` et
  `20270114100000_csfmmph_honours_wait_for_players.sql`.
- **Tout est automatique, seul le vote est manuel.** `csf_auto_ballon_dor` (service role
  uniquement) clôt les votes échus, dépouille, publie le lauréat puis ouvre l'édition suivante.
  Elle n'ouvre que si chaque saison **démarrée** de l'édition visée est `completed`/`archived`
  (une compétition restée en `draft`/`registration` ne bloque pas), une seule fois par saison
  d'ancrage, et jamais tant qu'une édition est `voting`/`closed`. L'ancrage est la saison de
  Ligue des Champions dès qu'elle a démarré, sinon la première ligue lancée. Une édition close sans aucun bulletin au bout de sept jours passe en
  `cancelled` : sans vote, pas de lauréat, et l'édition suivante est libérée.
- Déclencheurs : `scheduleBallonDorAutomation()` (après `after()`) à la clôture d'une saison, et
  le cron quotidien `/api/csfmmph/push/dispatch` qui fait aussi avancer le scrutin. Aucune
  troisième entrée dans `vercel.json` (plafond du plan).
- Les RPC manuelles (`csf_open_ballon_dor`, `csf_close_ballon_dor`, `csf_publish_ballon_dor`)
  restent réservées aux ADM principaux comme secours.

## Hall of Fame réversible

- `csf_remove_hall_of_fame(id, motif)` retire une plaque ; réservé aux ADM principaux et
  journalisé avec son motif. Une intronisation erronée n'est plus définitive.
- La publication d'un Ballon d'Or intronise son lauréat (catégorie `ballon_dor`) : le Hall of
  Fame ne dépend plus seulement d'une saisie manuelle.

## Motion des trophées

- Palmarès : cartes du registre qui apparaissent en cascade (`csf-registry-in`), liseré doré au
  survol ; filtre et tri restent instantanés (état local, pas de requête).
- Hall of Fame : projecteur d'intronisation, année révélée, portrait qui s'allume.
- Livre des records : valeurs comptées (`data-count` sur `.csf-record__value`) et
  trait d'or qui se trace.
- Titres historiques : liseré d'or qui se déploie sur chaque ligne.
- Vitrine du profil : halo qui respire sous chaque trophée (`csf-trophy-breathe`), socle qui se
  soulève au survol. Pas de rotation.
- Le compteur de `Motion.tsx` n'écrit que dans le nœud texte : les spans
  (unités, suffixes) sont préservés.
- Barrage : championnat séparé « Barrage Ligue des Champions » (10 players, une
  poule aller), créé par le cycle et par `20261222120200`. Les 4 premiers
  rejoignent la LdC par une règle `direct` 1-4 ; les places 5-6 de chaque
  championnat y mènent. La capacité LdC doit valoir 24
  (`ligues × directs + 4`), sinon le cycle refuse la création.

## Couche de mouvement (`src/app/csfmmph/motion.css`)

- Trois registres nommés : le papier (coupes nettes), la lumière (boucles lentes),
  le moment (révélation). Durées dans les tokens `--csf-motion-*` de `csfmmph.css`.
- Quatre gestes réutilisables :
  - `data-mask` sur un titre → `csf-mask-in` (le titre se dévoile par le bas).
  - `.csf-rule` → `csf-rule-in` (filet qui se trace depuis son origine).
  - `data-decode` sur un micro-label → résolution caractère par caractère
    (`decodeFrame` dans `src/lib/csfmmph/motion.ts`, testé).
  - `data-breathe` → halo qui respire, bornes réglables via
    `--csf-breathe-min` / `--csf-breathe-max`.
- Ne jamais animer une propriété de mise en page. Uniquement `opacity`,
  `transform`, `clip-path`, `color`.
- Le masque et le filet sont des animations CSS pures, sans observateur : un état
  masqué par `clip-path` empêche `IntersectionObserver` de voir l'élément, donc
  le déclenchement au scroll ne se ferait jamais.
- `Motion.tsx` n'écrit dans un nœud texte (compteurs, décodage) qu'une fois la
  fibre React posée sur l'élément. Sinon React régénère l'arbre après une erreur
  d'hydratation et les classes de révélation sont perdues.
- Le scan des mutations ne parcourt que les sous-arbres ajoutés.

## Ballon d'Or (deux tours et révélation)

- Vingt nommés, figés à l'ouverture (`computeNominees` → `csf_open_ballon_dor`, qui accepte 3 à 20).
- Chaque player éligible classe **trois** favoris : 5, 3 puis 1 point. Éligibilité :
  participation active à une des cinq ligues principales ou à la Ligue des Champions de l'édition
  (barrage exclu), décidée par `csf_ballon_dor_eligible`.
- Le vote est facultatif : « Je ne vote pas » écrit une abstention (`csf_ballon_dor_abstentions`)
  et l'annonce ne revient plus.
- Barème du bulletin : 5, 3 puis 1 point — `BALLOT_POINTS` côté TS **et** `csf_ballon_dor_tally` /
  `csf_ballon_dor_ranking` côté SQL. Migration `20270109090000` : le dépouillement gardait l'ancien
  barème à dix rangs (10/9/8) alors que le bulletin n'accepte que trois noms, donc il affichait des
  totaux qui ne correspondaient ni au libellé « 5, 3 puis 1 point » ni au classement composite.
  Le dépouillement ne liste que les nommés qui ont marqué, et `ballots` compte les bulletins
  distincts (`count(distinct voter_member_id)`), pas les lignes de vote.
- Deux tours : `voting` (players) → `admin_voting` (ADM, poids de rôle) → `closed` → `published`.
  `csf_ballon_dor_close_players` puis `csf_ballon_dor_close_admins` ; l'automatisation enchaîne
  7 jours de players et 3 jours d'ADM.
- Score final (`csf_ballon_dor_ranking`) : 35 % vote normalisé, 25 % note (4 → 0, 8 → 100),
  30 % performance (résultat 45 %, attaque 30 %, défense 25 %, volume 25 %) et 10 % palmarès
  (Soulier d'Or, meilleure défense, titres et coupes). La performance pondère les matchs :
  1 pour les cinq ligues et la Ligue des Champions, **0,45 pour le Week-end Challenge**,
  **0,50 pour la Coupe du Nouvel An**, 0 pour les autres compétitions hors cycle. La
  pondération est affichée, jamais cachée :
  `FINAL_SCORE_WEIGHTS` / `FINAL_SCORE_FORMULA` (`src/lib/csfmmph/ballon-dor.ts`) portent le
  libellé, la RPC porte le calcul — les deux bougent ensemble, par migration.
- La valeur de **nomination** combine 45 % note, 40 % performance et 15 % palmarès
  (`playerValue`), avec au moins trois matchs dans une ligue principale ou la LdC. Une
  édition ancrée sur une saison archivée reste éligible au vote : le filtre `archived` ne
  s'applique qu'aux éditions sans ancre.
- La publication manuelle intronise aussi le lauréat au Hall of Fame (`category =
  'ballon_dor'`) et exige le statut `closed` ; l'automatisation fait de même.
- `csf_ballon_dor_spotlight(membre)` décide la superposition : bulletin player, bulletin ADM, ou
  révélation. Réservée à la clé de service — le serveur passe l'identifiant du membre, aucun
  navigateur ne peut interroger l'état d'un autre.
- `BallonDorSpotlight` est monté dans le layout CSFMMPH. Non retirable : pas de croix, pas de clic
  sur le fond, pas d'Échap. On en sort en votant, en s'abstenant explicitement, ou après la
  révélation (`csf_ballon_dor_mark_reveal`).
- Révélation : 5e → 1er puis carte du lauréat (club, note, matchs, performance, score), son `trophy`.
  `prefers-reduced-motion` l'affiche d'un coup.
- `TopThreePicker` ne propose jamais le votant lui-même ; les règles pures du bulletin vivent dans
  `src/lib/csfmmph/ballon-dor.ts` et sont testées.
- Le classement en cours est épinglé en haut du sélecteur (`.csf-top3__board`, places 1-3 et points
  5/3/1) et se remplit à chaque nommé placé.
- La liste des nommés est un accordéon : toucher une ligne ouvre sa saison dessous
  (`.csf-top3__row.is-open`), une seule à la fois, et le volet porte l'action « Placer en 1er/2e/3e »
  ou « Retirer ». Un nommé déjà placé reste dans la liste, marqué de son rang.
- Les chiffres du volet viennent de `csf_ballon_dor_candidate_stats(p_season_ids, p_member_ids)` : bilan,
  buts, clean sheets et moyennes de relevés agrégés depuis `csf_match_outcomes` +
  `csf_match_stats`. Une requête, jamais le rechargement des sept championnats.
  `loadNomineeSeasonStats` fournit les mêmes saisons que la nomination (saison courante de chaque
  championnat pesé, barrage exclu) et alimente à la fois la page et la superposition.
- Tests SQL : `psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_ballon_dor.sql` (deux tours, top 3,
  éligibilité), `… csfmmph_ballon_dor_auto.sql` (cycle automatique), `… csfmmph_ballon_dor_spotlight.sql`
  et `… csfmmph_ballon_dor_nominee_stats.sql`. Chaque test se termine par un `\echo ' OK — …'` :
  `scripts/csfmmph-verify-local.sh` ne retient que ces lignes.

## Images de partage de la saison

- `loadSeasonXi` (`src/server/csfmmph/season-xi.ts`) réunit **tout championnat dont la saison est
  lancée** — les cinq ligues, la Ligue des Champions, les coupes et les sélections —, chacun avec son
  poids (`rankingWeight`). Le barrage reste exclu (poids 0). Une édition `archived` reste comptée
  tant qu'aucune saison plus récente ne l'a remplacée (`seasonCountsForXi`) : le Week-end Challenge
  fermé continue donc de peser dans l'onze et dans la note de saison. La page
  `/csfmmph/onze-de-la-saison` (« Onze de la saison (Officiel) ») et l'image lisent la même donnée,
  elles ne peuvent pas diverger.
- Un membre porte **une participation par compétition** : le même joueur existe en ligue et en Ligue
  des Champions. `lineupCandidates` fusionne donc les fiches par membre (`playerKey`, `memberId` en
  repli sur `participationId`) : ses matchs s'additionnent (3 de ligue + 1 de LdC = 4) et sa note est
  la moyenne pondérée des deux. La fiche retenue est la participation où il a le plus joué — c'est son
  club de la saison. `buildCombinedXi` et `buildBench` dédoublonnent par membre, pas par
  participation : sans cela, un joueur pouvait occuper deux places ou revenir sur le banc.
- Le banc : `buildBench` (`src/lib/csfmmph/lineup.ts`) choisit **cinq** remplaçants après le onze,
  avec le seuil de 6,0 et l'interdiction de reprendre un titulaire (`used`). C'est un **classement,
  pas une seconde composition** : les quatre places de champ vont aux meilleures notes restantes et
  le rail s'affiche par note décroissante. Un gardien occupe **au plus une** place, celle du meilleur
  gardien restant (score de gardien) ; les autres gardiens n'y figurent pas, sinon les profils
  défensifs — majoritaires — évinceraient tout le monde de champ. Chaque carte porte le poste réel du
  joueur (`preferredRole`), jamais celui de la place. Une place sans candidat reste vide.
  Affiché par `Bench.tsx` sous le terrain, et en pastilles sur `SeasonXiCard` (libellés `Gardien` /
  `Défenseur` / `Milieu` / `Attaquant` mappés par `roleCode`).
- `preferredRole` tranche l'égalité exacte gardien/défenseur en faveur du champ : un club qui encaisse
  peu sans produire de jeu obtient les deux mêmes scores, et le gardien ne doit pas monopoliser
  l'unique place. C'est une décision d'**affichage et de banc** : `buildXi` garde son propre
  `bestRole` (l'argmax, gardien d'abord), donc le onze ne bouge pas. Conséquence assumée : le onze
  remplit ses lignes au poste strict, un joueur classé gardien n'entre pas dans le tour défenseur
  même si son score défensif dépasse celui d'un titulaire (cas RMD, 6,6 sur le banc).
- Deux cartes PNG via `next/og` : `SeasonXiCard` (le 4-3-3 de la saison, postes libres visibles)
  et `TopPlayersCard` (les vingt meilleures notes, deux colonnes). Routes `/api/csfmmph/season-xi-card`
  et `/api/csfmmph/top-players-card`, `noindex`, cache 120 s.
- Boutons : `SeasonXiShare` et `TopPlayersShare` (client, sur `ShareImage`) — l'image est rendue par
  le serveur, jamais capturée à l'écran.
- Les données des cartes sont préparées par `src/lib/csfmmph/season-cards.ts` (testé) : jamais de
  mise en forme dans le composant Satori.
- Satori refuse `justifyContent: 'space-evenly'` et plante sur une propriété de style laissée à
  `undefined` (« Cannot read properties of undefined (reading 'trim') ») : écrire les clés
  conditionnelles par étalement, jamais `top: cond ? 1 : undefined`.
- L'écusson des images passe par `csfEmblemDataUri` (`src/components/csfmmph/emblem-markup.ts`),
  source unique du SVG partagée avec `CsfEmblem`.
- La carte du onze est un poster doré : texture brossée (rayures obliques posées en `rotate`),
  terrain en lignes sombres, écussons de club en URL absolue (`csfPublicUrl`), plaque
  `[poste] NOM` avec code court (`roleCode`) et note en pastille. Les lignes sont posées en
  pourcentage (`LINE_TOP`) pour ne pas tomber sur le rond central.
- Mouvements au classement : `src/lib/csfmmph/rating-moves.ts` compare le classement courant à
  celui d'avant le **dernier changement réel** du top 20 (on remonte les `csf_match_results.validated_at`
  jusqu'au premier où l'ordre différait), jamais à un instantané en base. Un match validé qui ne
  touche aucun des vingt premiers ne doit pas remettre les flèches à zéro.
  `move > 0` → flèche verte, nombre **sous** la flèche ; `move < 0` → rouge, nombre **au-dessus** ;
  `0` → tiret ; `null` (aucune place comparable) → flèche verte seule. Un player sorti du top 20
  n'est plus affiché, son entrée se lit donc comme une flèche verte avec le nombre de places.
- Le classement se rafraîchit **au moment où un résultat est saisi** : `LiveTopRatings` écoute
  `csf_match_results` (et `csf_matches`) en temps réel et regroupe les rafales (1,2 s) ; le sondage
  45 s et le retour d'onglet ne sont que des secours. La publication `supabase_realtime` est étendue
  par `20270106090000_csfmmph_rating_moves_realtime.sql` — sans elle, seul le sondage fonctionne.
- Chaque validation ou correction de résultat appelle `revalidateRankings()` (`src/server/csfmmph/revalidate.ts`)
  pour régénérer `/csfmmph/ballon-dor`, `/csfmmph/onze-de-la-saison` et les deux routes de carte.
  La carte du top 20 est en `s-maxage=30` : ses flèches ne doivent pas dater de deux minutes.
- Périmètre et poids du classement des notes : `src/lib/csfmmph/ranking-scope.ts`. Toutes les
  compétitions comptent **sauf le barrage** (poids 0). Poids d'un match : 1 pour les cinq ligues,
  la Ligue des Champions et la Supercoupe ; 0,5 pour les autres coupes ; 0,25 pour les sélections
  (`category = 'world'`) ; 0,45 pour le Week-end Challenge, qui change de formule à chaque édition.
  La note de saison est la moyenne **pondérée** des notes de matchs (`weightedMean` dans
  `ratings.ts`). Une compétition sans saison n'est pas chargée (`listSeasons` en pré-contrôle), donc
  activer une coupe ne coûte rien tant qu'elle n'a pas de matchs.
- `seed_matches` (Ballon d'Or) est figé à l'ouverture de l'édition : la liste et la superposition
  affichent donc le total **vivant** de `csf_ballon_dor_candidate_stats` (toutes compétitions
  pesées) quand il existe, et retombent sur la graine sinon.
- Le classement affiché et l'image du top 20 trient par **note décroissante** (`ratingRows`,
  `topPlayersCardRows`) ; `loadNominees` garde son ordre de valeur pour la sélection des nommés.
  Ne pas afficher directement son ordre : une note plus haute ne doit jamais apparaître sous une
  note plus basse.
- La carte du top 20 est une liste noir et or : marbre (veines obliques), médaillon de l'écusson à
  gauche, deux colonnes `rang NOM / club` avec la note à droite, cartouche meilleure note /
  moyenne / écart en pied.
- Les dégradés **radiaux** d'une taille en `circle at …` sont aplatis par Satori (ils voilent toute
  l'image) : les fonds se composent en `linear-gradient` superposés.
- Satori ne comprend pas `repeating-linear-gradient`, ni les couleurs hexadécimales à 8 chiffres :
  rester sur `linear-gradient` / `radial-gradient` et `rgba()`.

## Sound design

- Moteur : `src/lib/csfmmph/sfx.ts` (WebAudio, aucun fichier audio). Bus commun →
  compresseur → sortie, plus une petite réverbération de salle (`ConvolverNode`
  avec impulsion synthétisée). Timbres feutrés : mailloche, cloches, nappes.
- Quatre sons : `tap` (bouton, 60 ms), `success` (toast ok), `error` (toast refus),
  `trophy` (entrée au Hall of Fame, carte du podium). Niveaux par son dans `LEVELS`
  (pic mesuré ≈ −18 dBFS pour `tap`, −14 dBFS pour `trophy`).
- Règles : uniquement sur un geste volontaire — jamais au survol, au défilement ni
  au chargement. Le contexte audio n'est créé qu'au premier clic.
- Câblage : `CsfSoundRuntime` (délégation sur `.csf-btn` et `[data-sfx]`),
  `CsfSoundToggle` (bouton « Son / Muet », préférence `csf.sound` en localStorage),
  et `ActionForm` qui sonne selon la nature du toast (`toastSfx`).
- Ne pas ajouter de son « casino » (pièces, arpèges rapides, répétitions) : le
  registre reste celui d'une cérémonie institutionnelle.
- Aucun son global au clic : l'ancien `UISoundEffects` (pop.mp3 sur chaque
  `pointerdown`) est supprimé, il sonnait « enfantin » sur tout ChifPam. Les jeux
  gardent leurs propres sons, CSFMMPH garde son moteur et son interrupteur.

## Départage (tous les championnats)

Ordre officiel : points, confrontation directe (points puis différence), différence de
buts, victoires, buts marqués, buts encaissés. Côté SQL : clés `points`, `h2h`,
`h2h_diff`, `goal_diff`, `wins`, `goals_for`, `fewest_conceded`. Côté TS :
`DEFAULT_TIEBREAKERS` (`formats.ts`) et `rankGroup` (`fixtures.ts`).

## Compétitions spéciales (hors cycle)

- `csf_championships.category` : `main` (ligues, LdC, barrage), `special` (coupes hors cycle), `world` (sélections).
- Six compétitions semées par `20261224120000_csfmmph_special_competitions.sql` :
  Coupe du Monde, Ligue des Nations (monde) ; Nouvelle Saison, Nouvel An, Week-end Challenge, Supercoupe.
- Définitions et plans par défaut : `src/lib/csfmmph/specials.ts` (source unique, aucune colonne de format en base).
- Ouverture à la demande par un ADM principal : `src/app/csfmmph/special-actions.ts` + `/csfmmph/admin/specials`.
  Aucune saison n'est requise ; la capacité d'inscription est celle du format.
- La page publique `/csfmmph/championships` est **sensible à la session** : pour un ADM qui
  administre la compétition, la carte du deck porte « Gérer » (ou « Ouvrir une édition » vers
  `/csfmmph/admin/specials` pour une compétition hors cycle sans saison ouverte) et le héros
  propose « Administrer » au personnel. Sans session, elle reste un catalogue public.
- L'engagement unique ne s'applique qu'aux compétitions `category = 'main'`
  (TS : `activeEngagement` ; SQL : `csf_submit_application`), les spéciales se jouent en parallèle des ligues.
- `cycle_kind` fait foi pour le type de calendrier (`settingsFixtureKind`) : la RPC de création
  réécrit `legacy_kind` avec `custom`, ne pas s'y fier.
- Clôture automatique : `csf_auto_close_if_complete` marque une phase terminée dès que tous ses
  matchs sont validés. Une phase déclarée sans aucun match de son étape bloque encore la clôture
  (le tableau généré par `csf_add_knockout_fixtures` n'a pas de `phase_id`).
- Supercoupe : ouverte à la création de l'édition suivante (`ensureSupercupEdition` appelée par
  `createSeasonCycleAction`, avant les ligues) avec les six champions de l'édition qui s'achève.
  Elle se joue donc en tête de la nouvelle édition. Les ligues attendent sa fin : `calendarHold`
  (`auto-season.ts`) renvoie « En attente de la Supercoupe » tant qu'une édition de Supercoupe
  est ouverte. Si le champion d'Europe est aussi champion de sa ligue, le vice-champion remplace sa place.
- Ordre du cycle : les ligues et la LdC avancent ensemble, le **barrage attend la fin de la LdC**
  de la même édition (`calendarHold`), la Supercoupe ouvre l'édition suivante.
  `ensureOpenEditionCalendars` balaie les éditions encore ouvertes après chaque clôture : ce qui
  attendait une compétition bloquante démarre dès qu'elle est terminée.
- Championnats principaux : les équipes sont **reconduites** (`copyPreviousParticipants` copie les
  players et leurs clubs, sans inscription). Aucune case à cocher : un ADM principal remplace
  quelqu'un avec `csf_replace_participant`.
- La phase éliminatoire se joue en match unique ; l'aller-retour n'existe qu'en phase de groupes.
- Le statut affiché d'un championnat vient de sa **saison ouverte**, pas de `csf_championships.status`
  (souvent resté `upcoming`). `displayChampionshipStatus` / `championshipStatusLabel`
  (`src/lib/csfmmph/championship-status.ts`) alimentent le portail, la liste publique et l'administration.
- Toute compétition avec une phase de groupes affiche l'onglet « Groupes » et les poules dès
  l'ouverture, même sans participant : `buildPhaseTables` fabrique les groupes déclarés
  (`Phase de groupes · 4 groupes`) à partir de `settings.groups`. Le même rendu sert la vue
  d'ensemble et l'onglet, en public comme dans `/csfmmph/admin/championships/[id]`.
- Les cartes de poules et le tableau final sont génériques : le prochain tour vient de
  `knockoutRoundName(total)` (quarts, huitièmes…), jamais d'un libellé LdC codé en dur.
- La sélection des participants est destructive : `csf_sync_participants` supprime les joueurs non
  cochés. Le formulaire envoie donc `renderedMemberIds` (l'état au rendu) et l'action refuse
  d'enregistrer si un participant est arrivé entre-temps (`participantsAddedSinceRender`) : une page
  restée ouverte ne peut plus effacer les inscriptions récentes.

## Identité publique et référencement

- `src/lib/csfmmph/institution.ts` est la source unique de l'identité : nom, développement de
  l'acronyme, description, URL, logo, sujets d'autorité. Les métadonnées, les données
  structurées et la page institution en dérivent — ne pas réécrire ces libellés ailleurs.
- Le layout CSFMMPH injecte un graphe `SportsOrganization` + `WebSite` sur chaque page ;
  `/csfmmph/institution` ajoute `WebPage`, `BreadcrumbList` et `FAQPage`.
- L'acronyme doit rester développé mot pour mot (« Communauté Sakalakawèl de FC Mobile des
  meilleurs players d'Haïti ») : c'est ce que les moteurs rapprochent du nom.
- `sameAs` n'est renseigné que si `NEXT_PUBLIC_CSF_SOCIAL` liste des URL réelles. Aucun profil
  ne doit être inventé.
- Le sitemap déclare aussi chaque championnat (`listChampionships`), pas seulement les routes
  fixes de `PUBLIC_ROUTES`.

## Notifications push

- Trois objets : `csf_push_subscriptions` (un abonnement par appareil),
  `csf_push_outbox` (file d'envoi), `csf_push_enqueue` (porte d'entrée).
- Les déclencheurs SQL n'empilent que des lignes ; l'envoi réseau vit dans
  `src/server/csfmmph/push.ts` et utilise `VAPID_PRIVATE_KEY`, jamais la base.
- Envoi immédiat via `after()` (`push-kick.ts`) dans les actions de mutation ;
  cron quotidien en rattrapage.
- Un déclencheur qui échoue ne doit jamais faire échouer l'action métier.
- Une ligne n'est clôturée que si aucun appareil visé n'a échoué ; sinon
  `attempts` augmente et `last_error` garde l'erreur, jusqu'à
  `csf_push_max_attempts()` (5). Une ligne sans abonné est clôturée aussitôt.
- Le sort d'un lot s'écrit par `csf_push_settle(jsonb)` (service_role seul).
  `settleOutboxRow` (`push.ts`) décide, la SQL enregistre — testé en unité.
- `/csfmmph/admin/push` (ADM principaux) montre la file, les échecs et
  `last_error`, permet « Envoyer la file » et « Relancer » une ligne
  (`csf_push_status`, `csf_push_recent`, `csf_push_retry`).
- `/api/push` est la route historique ChifPam : elle exige `PUSH_API_TOKEN` et
  reste fermée sans jeton. Le webhook de la base appelle l'Edge Function
  `send-push`, pas cette route.
- Sur iPhone, le push exige iOS 16.4+ et l'installation sur l'écran d'accueil :
  ne pas promettre mieux dans l'interface.
- Jetons de diffusion : `src/lib/csfmmph/push-auth.ts` accepte **toute** variable
  configurée (`PUSH_API_TOKEN`, `CRON_SECRET`) sans préséance. Ne jamais revenir à
  `PUSH_API_TOKEN || CRON_SECRET` : un `PUSH_API_TOKEN` ajouté éclipserait le
  `CRON_SECRET` que Vercel Cron envoie et la relève quotidienne tomberait en 401.
  `/api/push` (route historique) reste fermée : 401 sans `PUSH_API_TOKEN`.
- Runbook : `docs/CSFMMPH_PUSH.md`. Test SQL : `supabase/tests/csfmmph_push_service.sql`.

## Invariants métier

- Un player est un `csf_members` permanent. Une inscription à une compétition est un `csf_participations`.
- Le logo d'une participation vit dans `csf_participation_assets` et n'est jamais copié sur le profil.
- Le logo d'un participant s'envoie par un formulaire HTML vers `POST /api/csfmmph/participation-logo`
  (multipart, service role côté serveur, puis RPC `csf_attach_participation_logo` / `csf_clear_participation_logo`).
- **Logo du club automatique** (migration `20270116090000`) : quand un club est choisi ou affecté,
  son logo se charge tout seul s'il existe déjà dans la base — plus d'import en galerie à répéter,
  pour tous les types de championnats. `csf_club_logos` est le registre du logo canonique d'un club
  (chemin dans le bucket des logos de participation) ; `csf_attach_participation_logo` l'enregistre
  à chaque import et `csf_backfill_club_logos()` a repris les logos existants. La copie du fichier et
  la pose de `logo_asset_id` vivent dans `src/server/csfmmph/club-logo.ts`
  (`syncParticipationClubLogo`), appelé par `setParticipationClubAction`, l'acceptation de candidature,
  l'ajout manuel, la reconduction des équipes et la Supercoupe. Un logo posé à la main (asset sans
  `club_id` sur `csf_participation_assets`) n'est jamais écrasé. Rattrapage : bouton « Synchroniser
  les logos » sur `/csfmmph/admin/clubs` (`syncAllClubLogosAction`).
- La page d'administration lit `csf_admin_participations` et `csf_admin_season_clubs` (security definer) :
  la liste des participants et le catalogue des clubs ne dépendent plus de la RLS.
- `csf_set_participation_club` autorise automatiquement un club hors saison tant que le calendrier
  n'est pas généré ; après génération, le club doit d'abord être coché dans les clubs autorisés.
- La direction gère le club et le logo d'une participation depuis
  `/csfmmph/admin/championships/[id]?season=…` : `csf_set_participation_club` (null détache le club),
  `csf_attach_participation_logo`, `csf_clear_participation_logo` (l'asset reste historique).
- `csf_set_season_clubs` refuse de retirer un club déjà attribué à un player actif.
- Entrées explicites pour la direction : boutons « Club / logo » sur chaque ligne du classement
  (championnat et saison), bouton « Gérer clubs et logos » dans l'en-tête, raccourci « Clubs et logos »
  dans l'administration (réservé aux ADM principaux, mène au catalogue `/csfmmph/admin/clubs`).
  Chaque carte participant (`id="participant-<id>"`) est ciblable par ancre.
- Les classements ne sont calculés que depuis des résultats validés (`csf_match_results.validated_at`).
- Une finale n'existe que dans une compétition à phase éliminatoire : un titre de ligue ne compte
  jamais comme finale. `src/lib/csfmmph/finals.ts` décide depuis les phases (`knockout`/`playoff`) ;
  un titre historique compte comme finale si son championnat est une coupe/spéciale ou a une phase
  éliminatoire. Ne pas revenir à « titre + vice-champion = finale ».
- Un ADM principal ne peut pas révoquer son propre rôle (`csf_revoke_role`) : seul un autre principal
  le peut, et jamais le dernier. L'interface affiche « Votre rôle » à la place du bouton.
- Les candidatures à traiter sont visibles hors administration : badge de compte sur le bouton Admin
  (`countPendingApplications`, RLS) et résumé en superposition une fois par session.
- La clôture d'une saison est transactionnelle et idempotente ; les archives sont figées.
- La phase finale se joue en aller-retour ; la finale reste toujours un match unique.
  `csf_add_knockout_fixtures` crée une `csf_ties` par slot (sans elle, aucun vainqueur n'avance).
- Le match d'appui (`leg = 3`) n'existe pas à la génération : `csf_advance_tie` le crée uniquement
  quand le cumul des deux manches est à égalité (jamais pour la finale), et le retire si une
  correction rend le cumul décisif. Les tirs au but ne sont exigés que sur un match décisif à lui
  seul (match unique ou appui) : une manche retour nulle est légitime.
- Le tableau affiche une carte par confrontation (`bracketTies`), avec le cumul ; la manche d'appui
  n'apparaît que si elle existe. Test SQL : `supabase/tests/csfmmph_knockout_appui.sql`.
- Cycle automatique : les inscriptions restent ouvertes tant que `max_participants` n'est pas atteint.
  Dès que l'effectif est complet, `src/server/csfmmph/auto-season.ts` génère le calendrier
  (`buildFixtures` + `csf_replace_fixtures`). Aucun bouton « Générer le calendrier ».
- Toute action qui peut compléter un effectif appelle `ensureSeasonCalendar` : ajout manuel,
  candidature acceptée, qualifications placées, création d'édition **et `csf_sync_participants`**
  (la sélection à cocher). Oublier cet appel laissait les ligues à 10/10 sans calendrier.
  `calendarFeedback` transforme un effectif complet sans calendrier en erreur visible, plus jamais
  un succès silencieux.
- `csf_auto_close_if_complete` clôture la saison dès que son dernier match est validé
  (aucun match ouvert, au moins deux participants, aucune phase éliminatoire non terminée,
  au moins un match). Les ADM principaux peuvent la lancer ; la clé de service est acceptée pour
  que la validation d'un résultat par un ADM de championnat ferme aussi la saison. Sans cela,
  la finale du Week-end Challenge restait en `ready_to_close` et le titre n'était jamais attribué.
  `result-actions.ts` appelle `autoCloseSeason` (`src/server/csfmmph/auto-close.ts`) après chaque
  saisie, en plus des actions d'administration.
- `csf_create_season_v2` clôture les saisons non archivées du même championnat avant d'en créer une
  nouvelle et refuse si un match reste ouvert. Aucun bouton « Clôturer la saison ».
- Un résultat reste corrigeable après la clôture (`csf_correct_result_v2`) tant que la suite n'est pas
  lancée : aucune saison plus récente du championnat n'a de calendrier et les qualifiés n'ont pas joué
  (`csf_assert_correction_window`). ADM principaux et ADM du championnat y ont droit. La correction
  recalcule classement, podium, champion et qualifiés (`csf_refresh_qualifications`) puis ajoute une
  révision d'archive justifiée.
- `csf_replace_participant(participation, member, motif)` remplace le player d'une équipe en cours de
  saison : la participation garde son club, son logo, ses statistiques et ses résultats. Réservé aux
  ADM principaux, refusé sur une saison archivée et sur un player déjà engagé.
- La gestion d'un championnat (`/csfmmph/admin/championships/[id]`) ne porte plus le cycle de vie :
  elle affiche la saison ouverte et les opérations (clubs, logos, remplacement, résultats).
- L'onze type attribue les postes par performance (cascade ci-dessus). Une **ligue à dix** utilise
  `maxPerPlayer: 2` pour son onze de journée (`LineupBoard`) et son onze de saison
  (`SeasonXiPanel`) : le meilleur player comble le poste resté vide. La **Ligue des Champions**
  (24 players) et l'**onze officiel de la saison** utilisent `maxPerPlayer: 1` : aucun doublon.
  Un effectif plus court que onze avec `maxPerPlayer: 1` laisse des places vides. Le onze ne
  compte que la journée en cours (`lineupMatchday`) et repart de zéro à chaque nouvelle journée.
- L'onze de la saison (`/csfmmph/onze-de-la-saison`) se compose en **deux temps**
  (`buildCombinedXi`) : chaque championnat construit son onze (`buildXi`, sans duplication, seuil
  6,0), puis les lignes se comparent entre championnats — gardien contre gardiens, défenseurs contre
  défenseurs, milieux contre milieux, attaquants contre attaquants. Un joueur absent du onze de son
  championnat n'entre pas dans le onze commun, même si sa note dépasse un titulaire d'un autre
  championnat. Aucun quota par championnat : un championnat qui domine une ligne y place deux ou
  trois players. Les fiches sont fusionnées par membre : un joueur engagé en ligue et en Ligue des
  Champions ne peut pas y figurer deux fois.
- La note qui départage est celle de la **saison entière** (`overall` de `buildCombinedXi`) : le
  onze d'un championnat sert de porte d'entrée, pas de barème. Un joueur à 6,6 en ligue et 7,6 en
  Ligue des Champions est jugé sur (6,6 × 3 + 7,6) / 4, jamais sur son meilleur match ou sa
  meilleure compétition. Le onze, le banc et la carte affichent donc tous la même note de saison.
- Un poste resté libre est comblé par le meilleur profil encore disponible de la saison (poste
  strict d'abord, puis profil proche) : l'onze annonce 11/11 tant que l'effectif le permet, au lieu
  d'afficher une case vide.
- Poste de repli : `buildXi` applique la cascade (un joueur barré descend à son poste suivant, il
  n'a plus besoin d'un second passage de délogement). `buildCombinedXi` garde `displaceBench` : un
  joueur retenu par son championnat mais battu sur sa ligne prend le poste où il dépasse le
  titulaire. Le gardien reste un monde à part dans le onze commun.
- Aucun onze ne double un joueur, y compris une ligue à dix : la place reste vide plutôt que
  d'être occupée deux fois. Dans le onze commun, chaque joueur est comparé une seule fois, au
  poste qu'il occupe vraiment, et les autres partent au banc (cas Derby03 en Premier League :
  Herby708 ne se retrouve pas défenseur). La Ligue des Champions, à 24 players, ne double
  jamais personne.
- Une saison naît avec son catalogue de clubs : le trigger `csf_seasons_seed_clubs` reprend la
  sélection de la saison précédente, sinon les clubs dont `league_name` porte le nom du championnat.
  Sans club autorisé, aucune candidature n'est possible (« Clubs en préparation » côté public).
  `csf_fill_season_clubs` permet à un gestionnaire de rattraper une saison vide.
- Un match a trois états : en attente (`scheduled`/`pending`/`postponed`), ouvert (`live` : score
  provisoire via `csf_save_live_result`, jamais compté), terminé (`validated`/`forfeit`).
  `submitted` reste « à valider ».
- Le podium d'un format à élimination vient de la finale (`csf_season_podium`), jamais du classement cumulé.
- Les slots du tableau suivent une disposition en tas : finale = 1, demies = 2-3, quarts = 4-7.
  Le vainqueur du slot `s` alimente `floor(s / 2)` ; `csf_add_knockout_fixtures` sème la phase finale des groupes.
- Jointures PostgREST ambiguës : `csf_seasons` porte trois clés étrangères vers `csf_participations`
  (saison, champion, finaliste, troisième). Toute lecture de `csf_participations` qui embarque une
  saison doit nommer la contrainte : `csf_seasons!csf_participations_season_id_fkey(...)`.
  Même règle pour `csf_members` depuis `csf_admin_assignments` (member_id, granted_by, revoked_by,
  mentor_id) : `csf_members!csf_admin_assignments_member_id_fkey(...)`. Sans le suffixe, PostgREST
  renvoie `PGRST201` et le code lit `data = null` sans erreur visible.
- Un championnat accepte autant d'ADM de championnat que nécessaire : l'index
  `csf_admin_one_active_championship` porte sur (member_id, championship_id). Seule la répétition
  exacte est refusée, avec un message français (`csf_admin_assignment_duplicate_guard`).
- La sélection des participants est synchronisée par `csf_sync_participants` (la liste cochée devient la liste exacte).
- Un player n'a qu'un engagement actif à la fois : une participation active (ajout direction) ou une
  candidature en attente / acceptée / liste d'attente sur une saison en cours qui chevauche la période
  visée interdit toute autre candidature. La règle vit dans `csf_submit_application` et
  `src/server/csfmmph/eligibility.ts` (`activeEngagement`), avec un message dédié par situation.
  Les saisons `completed` / `archived` ne bloquent plus. Seuls les championnats principaux comptent :
  la LdC et le barrage se jouent en plus de la ligue et ne bloquent rien.
- Cycle Ligue des Champions : les qualifiés d'une édition jouent la LdC de l'édition **suivante**.
  À la clôture de A, `csf_apply_qualifications` enregistre les qualifiés en attente (la LdC de A n'est
  jamais ciblée : `edition_no is distinct from`) ; à l'ouverture de B, `createSeasonCycleAction` crée la
  saison LdC et place les qualifiés en attente. La LdC de B se joue donc en parallèle des ligues de B.
  La première édition n'a pas de LdC : ses qualifiés ouvrent celle de la deuxième.
- Barrage Ligue des Champions : le 5e de chaque ligue (5 players), les 4 premiers rejoignent la LdC.
  Le barrage de A se joue à la fin de A et alimente la LdC de B. Aucune candidature n'y est possible
  (UI « réservé aux qualifiés » et refus RPC) ; les places viennent des règles de qualification.
- Remplacement : un remplacement décidé par un ADM principal dans un championnat principal (kind
  `league`, hors LdC/barrage) transfère aussi la participation du player en Ligue des Champions de la
  même édition (`csf_replace_participant`). Les coupes et le barrage ne propagent rien.
- Candidatures : la file de travail est `pending` + `waitlisted`. Une candidature acceptée n'est jamais
  comptée dans « À traiter » ni affichée par défaut ; elle reste consultable via l'onglet Acceptées.
  La page `/csfmmph/admin/applications` regroupe les dossiers par championnat (`status=open` par défaut).
- La page de gestion d'un championnat ne montre plus de carte « saison en cours » ni de section
  « phases et calendriers » : la saison se choisit par pastilles dans l'en-tête, et le calendrier, les
  matchs puis le tableau final se génèrent seuls (`ensureSeasonCalendar`, `ensureKnockoutSeeding`).
  Seules les actions réellement en attente apparaissent (tableau final à semer, qualifications à placer).
- Identité des players (`/csfmmph/admin/championships/[id]`) : la liste est repliée (accordéon
  `<details>`), avec recherche et filtres Tous / Sans club / Avec club. Les players sans club sont
  signalés en ambre (badge + liseré) ; la fiche s'ouvre au clic sur le nom.
- Alertes : `ApplicationAlerts` (layout CSFMMPH, ADM principaux uniquement) affiche chaque nouvelle
  candidature en superposition. Realtime sur `csf_season_applications` quand la publication
  `supabase_realtime` l'accepte, sinon sondage de 45 s (`pendingApplicationAlertsAction`).
  Ajout, retrait et synchronisation sont réservés aux ADM principaux (`csf_is_principal()`).
- Hiérarchie administrative : `csf_admin_assignments.hierarchy_rank` (1 = tête de l'arbre) et
  `mentor_id` (parrain). IN_GOD_I_BELIEVE (CSF-000002) est rang 1, HUIKLOM (CSF-000003) rang 2 ;
  les conseillers se rattachent au rang 2. La vue `csf_admin_badges` n'expose que
  `member_id` + `role` (étoile publique) et la RPC `csf_admin_hierarchy()` est réservée au conseil.
- Un ADM de championnat doit d'abord être membre du conseil (contrôle dans `csf_grant_role` et
  dans le trigger `csf_admin_assignment_guard`). Un conseiller sans délégation ne saisit pas de
  résultat et ne touche pas aux logos : `csf_can_manage_championship` ignore le rôle `council`.
- Toute opération sensible passe par une RPC `security definer` qui vérifie `auth.uid()` côté serveur.
- Les gestes lourds ou irréversibles (créer une saison, ouvrir une édition, saisir un titre,
  révoquer un rôle, déclarer un forfait, supprimer) passent par `<ActionForm confirm={{…}}>` :
  `ConfirmDialog` affiche titre, détails et note avant d'appeler l'action. Aucun `window.confirm`.
- Une politique RLS ouverte à `anon` ne peut appeler que des fonctions exécutables par `anon`
  (`csf_season_is_public`). `csf_can_manage_season` est réservée aux comptes connectés : l'appeler
  dans une politique `to anon` casse toute la lecture (page de candidature servie avec la clé anonyme).
- Les pages publiques lisent avec la clé anonyme : tout ce qu'elles affichent doit passer la RLS `anon`.
- La clé `SUPABASE_SERVICE_ROLE_KEY` reste exclusivement côté serveur.

## Journal d'audit (administration)

- `src/lib/csfmmph/audit-log.ts` : `auditDayKey`, `auditDayLabel` (« Aujourd’hui », « Hier », puis
  la date longue), `groupAuditByDay` et `filterAuditEntries` (auteur, rôle, action, objet,
  justification ; accents et casse ignorés via `normalizeSearch`), testés.
- `AuditLogTable` regroupe le journal par journée dans un `<tbody>` par jour, avec l’heure seule en
  colonne : les 200 dernières entrées restent lisibles sans défiler au hasard.

## Déploiement et migrations

- Toute mise à jour qui touche le schéma ajoute une migration dans `supabase/migrations/` avec une version unique supérieure au dernier fichier. Ne jamais modifier une migration déjà appliquée.
- Si aucune migration n'est nécessaire, l'indiquer explicitement dans la PR.
- Production : `https://chifpam.vercel.app` (l'ancien domaine `chif-pam-elite.vercel.app` redirige en 307).
  Le proxy réécrit les pages `/csfmmph/admin/*` non authentifiées vers la connexion en HTTP 200 :
  un 200 sur ces routes ne prouve pas un accès.
- Les migrations sont appliquées par l'intégration GitHub de Supabase sur `main` (pas GitHub Actions), puis Vercel déploie l'application.
- Après chaque merge : vérifier les logs Supabase, le statut Vercel, les routes principales et les objets SQL créés.
- `supabase/config.toml` est absent : l'intégration applique les migrations mais ne déploie pas les Edge Functions. Ne pas compter sur `send-push` sans configuration dédiée.
- Ne jamais pousser sur `main` sans vérifier `supabase_migrations.schema_migrations` : l'intégration rejoue tout fichier dont la version n'est pas enregistrée.
- Vérifier après chaque merge qu'un déploiement `csfmmph-production` (GitHub Deployments) accompagne le commit. L'intégration a déjà cessé de déployer après le commit #33 ; dans ce cas, exécuter `supabase/CATCHUP_20261211.sql` dans le SQL Editor.
- Les erreurs « could not find the function » remontées par l'application signifient une base en retard, pas un bug de code.
- Les versions de migration doivent être uniques. Les deux fichiers `20260913` ont été renommés en `20260913000000` et `20260913000100`.

## Commandes

- `npm run typecheck`
- `npx eslint src/app/csfmmph src/components/csfmmph src/server/csfmmph src/lib/csfmmph src/app/api/csfmmph`
- `npm run build`

## Guide intégré

- Les étapes du guide vivent dans `src/lib/csfmmph/guide.ts` (`guideForPath`), rendues par `Guide.tsx`.
- Chaque `selector` doit exister sur la page ciblée : ajouter un `data-csf-tour="..."` sur le bloc visé.
- Le guide s'ouvre depuis le bouton flottant « Aide », l'entrée « Aide » de la navigation ou
  `window.dispatchEvent(new Event('csf-guide-open'))`.

## Next.js 16

- Le fichier proxy est `src/proxy.ts` (pas `middleware.ts`).
- `params` et `searchParams` sont asynchrones dans les pages.

## ChifPam Next (refonte 2026)

- Shell client : `src/components/chifpam/ChifPamShell.tsx`, styles `src/app/client/chifpam-next.css`.
  Accueil hybride `/client/home`, arcade `/client/arcade`, arène `/client/arena`, sponsors
  `/client/sponsors`, classements `/client/leaderboard`, communauté `/client/social`.
- Économie CP : `cp_ledger` est la source de vérité ; tout crédit passe par `cp_credit` et un bucket
  de `cp_budget` (`user_rewards`, `creator`, `platform`). Ne jamais écrire `profiles.jetons_cp`
  directement pour une récompense.
- Budget : les gains de jeu sont plafonnés par `user_rewards` et par `cp_daily_profit_cap`
  (500 CP/jour par défaut). Les jeux affichent un message si le budget est épuisé.
- Jeux serveur : Crash (`chifpam_crash_start/status/cashout/history`), Plinko
  (`chifpam_plinko_drop`) et Mines (`chifpam_mines_start/reveal/cashout/forfeit`,
  table `chifpam_mines_tickets`) calculent le résultat côté SQL. Le client Mines ne fournit
  ni position de mine ni gain.
- `cp_game_settle` exige une ligne `cp_game_results` serveur pour Plinko/Mines/Crash ; sans elle,
  le gain est nul. Les jeux legacy (Quiz, Biometric, Laser Vault) sont en **mode entraînement** :
  la mise est rendue, aucun profit n'est crédité, badge + bandeau explicites.
- Routes de jeu immersives : `ChifPamShell` ne rend ni sidebar ni topbar ni barre mobile pour
  `/client/crash`, `plinko`, `mines`, `quiz`, `biometric-hack`, `laser-vault`, `squidglass`,
  `hell-elevator`, `uno`. Ne pas réintroduire la navigation du shell dans ces pages.
- Arène : RPC `arena_*` (duel, ffa3, team2v2/team3v3, défis, salles privées, matchmaking).
  Les mises sont débitées à l'inscription ; `_arena_finish` prélève 10 % de rake, redistribue 90 %.
  Les réponses sont validées par `arena_submit_answer` (jamais côté client).
- Revenus : `finance_record_revenue` répartit le net éligible 65 % créateurs / 25 % utilisateurs /
  10 % plateforme. `_finance_recompute` alimente `user_rewards` en CP. Console `/admin-chif-pam/revenue`.
- Publicité : `ad_start_session`, `ad_mark_return`, `ad_set_consent`, `ad_postback_reward`.
  Le Direct Link Monetag ne crédite aucun CP ; seul un postback signé (`/api/ads/postback`,
  `MONETAG_POSTBACK_SECRET`) crédite le format récompensé. Popunder uniquement après consentement.
- Migrations de la refonte : `20261230120000` à `20261230209000`. Vérifier
  `supabase_migrations.schema_migrations` avant tout push sur `main`.


## Réseau social, portefeuille et publicités (2026-12-30)

- Amis : `chifpam_friendships` (une ligne par paire, statut `pending|accepted|declined`), RLS
  en lecture seule pour les deux parties, écritures uniquement par
  `chifpam_friend_request/respond/remove`. Page `/client/friends` (recherche, demandes,
  liste, défi direct). Un défi passe par `arena_send_challenge` et crée une notification.
- Portefeuille HTG : `chifpam_wallet_ledger` journalise conversion, hold/refund de retrait et
  ajustement admin. `chifpam_convert_cp` utilise `config_economie.taux_retrait_cp_vers_htg`
  (minimum 17 CP) et débite les CP via `cp_debit` avant de créditer les HTG.
- Admin : `chifpam_admin_set_balance` et `chifpam_admin_adjust_cp` exigent un motif et écrivent
  dans le journal. `/admin-chif-pam/users` expose les boutons HTG et CP.
- Publicités : `/admin-chif-pam/ads` + `chifpam_admin_set_ad_campaign`. Direct Link = 0 CP ;
  format récompensé = 3 CP maximum, uniquement sur postback signé. Le service_role est accepté
  pour ces RPC admin, les actions serveur les appellent avec la clé serveur.
- État de production volontaire : `user_rewards` = 0, `monetag-rewarded` inactive,
  `revenue_events` vide. Ne pas activer la campagne ni promettre des CP avant d'avoir financé
  le bucket et configuré le postback Monetag.


## Quiz autoritaire (2026-12-30)

- `chifpam_quiz_tickets` référence un ticket `cp_game_tickets` ; la mise est débitée par
  `cp_game_start('quiz', mise, 4)`, le gain est calculé en SQL puis `cp_game_settle`.
- `chifpam_quiz_start` tire 5 questions actives de `arena_questions` (RLS admin seulement) et ne
  renvoie jamais `correct_index`. `chifpam_quiz_answer` note la question courante, applique un
  délai serveur de 20 s et renvoie la bonne réponse après coup. `chifpam_quiz_forfeit` solde à 0.
- Barème : 3/5 = ×1,2, 4/5 = ×2, 5/5 = ×4. Le budget `user_rewards` plafonne le profit ;
  sans budget, la mise peut être rendue mais aucun profit n’est créé.
- L’ancien Quiz OpenTDB côté client est remplacé par `/client/quiz` + `QuizGame`.
  `practice` reste uniquement sur Biometric et Laser.


## Journal et durcissement RLS (2026-12-30)

- `/client/history` est reconstruit : journal HTG (transactions + `chifpam_wallet_ledger`) et CP
  (`cp_ledger`), filtres Tout/HTG/CP, résumé entrées/sorties, abonnement Realtime aux transactions.
- Migration `20261230209000` : suppression des politiques historiques dangereuses.
  `transactions` : lecture limitée au propriétaire ou admin, mise à jour admin uniquement.
  `mises` : lecture admin + propriétaire, mise à jour admin uniquement.
  `tirages` : administration réservée à `is_admin()` (lecture publique conservée).
  `notifications` : insertion publique supprimée, mise à jour limitée au propriétaire.
- Vérification : une requête anon sur `transactions` ou `mises` renvoie `[]`, un PATCH anon est refusé.


## Notifications (2026-12-30)

- `/client/notifications` est reconstruit : filtres Tout / Non lues / Défis / Récompenses,
  marquage lu individuel et global, Realtime sur `notifications`, liens directs vers l’Arène.
- L’ancienne page de 2 000 lignes est remplacée par `NotificationsExperience`.


## Connexion (2026-12-30)

- `/connexion` est reconstruit dans l’identité v3 (fond nuit, halos, carte glass, formulaire
  téléphone + mot de passe). La logique est conservée : résolution téléphone → email,
  vérification `is_banned` / rôle, redirection `getHomeRouteForRole`.
- Le CSS de la refonte est importé par `src/app/connexion/layout.tsx`.


## Bandeau et titres (2026-12-30)

- Le bandeau global ne dit plus « gains CP désactivés » : il distingue les jeux autoritaires
  (Crash, Plinko, Mines, Quiz, Arène) des modes d’entraînement (Biometric, Laser).
- `PAGE_TITLES` couvre Notifications, Quiz, Jeu, Chat et Classement.


## Récompenses (2026-12-30)

- `/client/rewards` est reconstruit : calendrier du mois, série, niveau/XP, diamants, CP.
- La page lit la vraie colonne `daily_rewards_config.amount` (l’ancienne lisait `reward_amount`,
  absente du schéma, et affichait donc des bonus à 0).
- La réclamation utilise `claim_calendar_reward(p_user_id)` et met à jour CP, diamants, XP et niveau.


- Si `cp_budget_public().remaining_cp = 0`, le bouton de réclamation est désactivé et la page
  explique que la cagnotte doit être réapprovisionnée ; aucun CP n’est créé.


## Profil et privilèges de colonnes (2026-12-30)

- `/client/profile` est reconstruit : vitrine, niveau/XP, CP/HTG/diamants, édition du pseudonyme,
  du titre, de l’avatar et de la visibilité, changement de mot de passe, coupon, parrainage,
  déconnexion.
- Migration `20261230210000` : `UPDATE`/`INSERT` globaux révoqués sur `profiles` pour
  `anon`/`authenticated`. Seules `username`, `avatar_url`, `title`, `public_profile` restent
  modifiables par le propriétaire. Les soldes, rôles, bannissements et VIP passent uniquement par
  les RPC `security definer` ou le service_role.
- Migration `20261230211000` : `profiles.password` (vestige) n’est plus lisible par `anon`/
  `authenticated` ; les colonnes utiles restent accordées. La colonne n’est pas supprimée.
- Vérification : PATCH `jetons_cp`, `balance`, `role`, `is_banned` → 403 ; PATCH `username`/
  `avatar_url` → 204 ; SELECT `password`/`*` → 403 ; SELECT explicite → 200.


## Fuites Realtime et loterie (2026-12-30)

- Migration `20261230212000` a masqué `chiffre_gagnant` au public.
- Migration `20261230213000` sauvegarde `profiles.password` dans
  `profiles_legacy_password_backup` puis retire la colonne de `profiles` (Realtime diffuse la
  ligne entière et ignore les privilèges de colonne). Le tirage est retiré de
  `supabase_realtime` ; `/client/play` interroge `tirages_public` toutes les 15 s.
- Migration `20261230214000` : les politiques SELECT `true` de `tirages` sont supprimées.
  Les joueurs lisent la vue `tirages_public` (sans `chiffre_gagnant`) ; les administrateurs
  lisent la table via la politique `is_admin()`.
- Vérification : anon `tirages` → `[]` ; anon `tirages_public` → lignes sans gagnant ;
  service_role `tirages` → gagnant présent.


## Inscription sans bonus et login téléphone (2026-12-30)

- Migration `20261230215000` : les triggers d'inscription ne créent plus 10 HTG de bienvenue ;
  le solde de départ est 0. Le téléphone vient des metadata avec repli sur `auth.users.phone`.
- `/connexion` tente l'email résolu, puis le téléphone directement si le compte n'a pas d'email
  (comptes legacy phone-only).


## Loterie (2026-12-30)

- `/client/play` est reconstruit : tirage ouvert, chiffres visibles, mise, gain potentiel, mises du
  joueur, état vide honnête quand aucun tirage n’est ouvert.
- La mise appelle `place_lottery_bet(p_tirage_id, p_number, p_amount)` : l’ancien appel omettait
  `p_tirage_id`, donc PostgREST ne trouvait pas la fonction.
- La lecture passe par `tirages_public` ; le chiffre gagnant n’est jamais envoyé au client.


## Monetag (2026-12-30)

- `MonetagRuntime` charge le popunder `al5sm.com/tag.min.js` (zone 12502645) uniquement après
  consentement explicite (`chifpam.ads.consent = granted`), jamais sur finance/profil/paramètres,
  après 6 s, et pas sur `saveData` / 2G.
- Le profil expose l’interrupteur et un lien direct `https://uplcm.com/4/12502641` ; aucun CP
  n’est crédité pour un clic ou une visite. Le postback Monetag n’est pas configuré, donc aucune
  récompense automatique n’est prétendue.

## Couche visuelle Liquid Glass (2026-12-30)

- `src/components/chifpam/visual/LiquidBackdrop.tsx` : orbes indigo/émeraude/violet, grille masquée et grain.
- `src/components/chifpam/visual/LivingEdges.tsx` : lueur directionnelle sur `.cpn-card`, `.cpn-hero`,
  `.cpn-game`, `.cpn-glass` et `.cpn-bento__tile`, uniquement pointeur fin et hors reduced-motion.
- `src/app/client/chifpam-next.css` : couche v3.1 en fin de fichier (verre, bento, dock flottant).
- Mobile : topbar opaque, pas de `backdrop-filter` sur cartes/héros/dock, pas d'animation de page
  (un calque animé faisait passer le contenu devant la topbar dans Chromium). Garder ces règles
  si on retouche le responsive.
- Le dock mobile utilise 44px+ de hauteur tactile, safe-area, état pressé et halo actif.

## Tactile Glass v4 (2026-12-16)

- Couche dédiée : `src/app/client/chifpam-tactile.css`, importée après `chifpam-next.css`
  dans `src/app/client/layout.tsx`. Elle ne remplace pas les tokens ni la structure.
- Cartes : dégradé vertical, reflet `inset` supérieur, bordure haute nuancée, accent radial
  très diffus et ombre profonde. Au survol desktop, l’arête prend la teinte de l’accent.
- Boutons : relief réel (highlight inset, ombre basse), états pressés `translateY(1px)`,
  variantes primaire/or préservées. Les pilules, chips et boutons d’icône partagent la même
  mécanique.
- Arène : `.cpn-choice` (`--mode`, `--stake`, `--segment`) remplace les rectangles Tailwind
  des formats, mises et visibilité. L’état actif combine halo, arête claire et indicateur bas.
  `aria-pressed` est posé sur les boutons concernés.
- Profil : `.cpn-avatar--xl` et `.cpn-mini-stat` donnent du relief au bloc identité et aux
  compteurs XP/parties/dépôts/série ; la barre de niveau utilise `Progress`.
- Dock : indicateur supérieur animé sur l’onglet actif, arête claire, ombre et zones tactiles
  conservées. Les champs de formulaire des cartes ont une surface creusée et un focus lumineux.
- Mobile : `backdrop-filter` reste désactivé sur cartes/verre/dock et l’isolation des cartes
  reste `auto` pour ne pas repasser devant la topbar. Les transitions sont coupées par
  `prefers-reduced-motion`.
- Accent tertiaire : `--cpn-tertiary: #ffab5e` / `--cpn-tertiary-2: #ff7a4d`, choisi dans
  la palette ambre de la page VIP. Il réchauffe le fond, le coin bas droit des cartes, le héros,
  les barres de progression, l’anneau de niveau et le trait actif du dock. Le vert reste l’action,
  l’or reste la valeur : ne pas promouvoir l’ambre en couleur d’action principale.

## Pages éditoriales (2026-12-16)

- Quatre pages clés portent `cpn-editorial` : Accueil, Arène, Profil, Récompenses.
  La largeur est plafonnée à 1260 px pour retrouver la présence de la page VIP sans
  étirer les modules sur toute la largeur du shell.
- La scène d’entrée combine `cpn-stage` (index en haut à droite), un filigrane d’icône
  (`cpn-stage__watermark`, masqué sur mobile) et un mot accentué en dégradé blanc → ambre
  (`cpn-h1__accent`). Le CTA principal reste unique ; les actions secondaires deviennent
  des `cpn-textlink`.
- `ChapterHeading` (`src/components/chifpam/ui.tsx`) remplace les en-têtes égaux : index,
  filet, kicker, titre et description. Les sous-sections utilisent `cpn-columnhead`.
- Les modules secondaires portent `cpn-quiet` (fond et ombre réduits, pas de translation
  au survol). `cpn-statband` regroupe trois chiffres dans une seule carte ; `cpn-linkrail`
  remplace les grilles de cartes secondaires en fin d’Accueil.
- L’Accueil suit cinq chapitres : 01 scène, 02 univers, 03 jeux, 04 journal, 05 explorer.
  Ne pas réintroduire la grille « Autres terrains » ni les trois cartes communauté :
  leurs liens vivent dans le rail final.
- Profil : la colonne de droite utilise `cpn-asidehead` (titres 17 px) pour ne pas
  concurrencer le chapitre « Votre vitrine » ; la grille est en `items-start`.
- Vérifier `overflow-x = 0` à 360/390 px et l’absence de `backdrop-filter` sur mobile
  après toute retouche de cette couche.

## Tables de jeu (2026-12-31)

- Migration `20261231000000_chifpam_game_tables.sql` : `cp_game_tables`, `cp_game_table_seats`,
  RPC `cp_table_create/join/get/start/close/leave/list`. Elle est déjà appliquée en production
  et enregistrée dans `supabase_migrations.schema_migrations`.
- Une table est **amicale** : aucune mise CP, aucun paiement CP. Le score live est la variation
  nette de `profiles.jetons_cp` depuis l’arrivée au siège. La clôture fige le score, classe les
  sièges et attribue de l’XP (60/40/25/10). Une table de moins de 2 sièges, non lancée, ou
  au-delà du plafond de 120 XP/jour n’attribue rien.
- `GameTableShell` (`src/components/game/`) remplace `NeonGameShell` sur Crash, Plinko, Mines,
  Biometric, Laser et Squid. `GameTableDock` est aussi monté en flottant sur Quiz. UNO et l’Arène
  gardent leurs tables natives. Le dock desktop est une rail fixe à droite ; en dessous de
  1180 px il devient un onglet latéral + feuille modale.
- L’URL porte `?table=CODE` : `cp_table_join` est idempotent, le dock rafraîchit le payload toutes
  les 5 s. Créer/Rejoindre/Lancer/Clôturer/Quitter passent uniquement par les RPC.
- `/client/arcade` liste les tables `open`/`live` des six dernières heures via `cp_table_list`.
- RLS : lecture des tables/sièges pour `authenticated`, écritures uniquement par les RPC
  `security definer`. Ne jamais écrire `cp_game_table_seats` depuis le client.
- Le score ne doit pas devenir une source de CP : pour une table récompensée en CP, il faudra
  un résultat serveur par jeu (`cp_game_results`) et une nouvelle migration ; ne pas réutiliser
  le delta de solde pour distribuer de l’argent.
