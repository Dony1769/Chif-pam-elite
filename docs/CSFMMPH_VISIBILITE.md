# CSFMMPH — être reconnu par les moteurs de recherche

Runbook de mise en visibilité. Le travail technique (identité, données structurées,
sitemap, page institution) est déjà en production ; ce document couvre ce qui se fait
hors du dépôt, dans l'ordre.

## État technique (fait)

| Élément | Emplacement |
| --- | --- |
| Identité canonique (nom, acronyme développé, description) | `src/lib/csfmmph/institution.ts` |
| Graphe `SportsOrganization` + `WebSite` | injecté par `src/app/csfmmph/layout.tsx` |
| Page qui définit l'acronyme | `/csfmmph/institution` |
| `WebPage`, `BreadcrumbList`, `FAQPage` | `/csfmmph/institution` |
| Sitemap (routes fixes + 13 championnats) | `src/app/sitemap.ts` |
| `robots.txt` (CSFMMPH public, zones privées exclues) | `src/app/robots.ts` |
| Balise de vérification Search Console | `src/app/layout.tsx` (`verification.google`) |

Vérifier après chaque déploiement :

```bash
curl -s https://www.chifpam.com/robots.txt | grep -i csfmmph
curl -s https://www.chifpam.com/sitemap.xml | grep -c "csfmmph/championships/"
curl -s https://www.chifpam.com/csfmmph | grep -o '"@type":"SportsOrganization"' | wc -l
curl -s https://www.chifpam.com/csfmmph/institution | grep -c "FAQPage"
```

Attendu : les seules lignes `Disallow` CSFMMPH sont admin/dashboard/profile/login/
register/auth/inviter ; 13 championnats ; 1 ; 1.

## 1. Google Search Console

La balise de vérification est déjà dans le HTML de production. Si la propriété
`https://www.chifpam.com` est validée, passer directement à l'étape 4.

1. Ouvrir <https://search.google.com/search-console>.
2. « Ajouter une propriété » → **Préfixe d'URL** → `https://www.chifpam.com`.
   La validation par balise HTML doit réussir immédiatement (la balise est servie).
   Ne pas choisir « Domaine » sauf si l'accès DNS du registraire est disponible.
3. Vérifier.
4. **Indexation → Sitemaps** → saisir `sitemap.xml` → Envoyer.
5. **Inspection de l'URL** : coller chaque URL ci-dessous, puis « Demander une indexation ».
   Une demande par URL, une par jour au maximum pour rester dans les quotas raisonnables.

```
https://www.chifpam.com/csfmmph
https://www.chifpam.com/csfmmph/institution
https://www.chifpam.com/csfmmph/championships
https://www.chifpam.com/csfmmph/players
https://www.chifpam.com/csfmmph/trophies
https://www.chifpam.com/csfmmph/hall-of-fame
https://www.chifpam.com/csfmmph/records
https://www.chifpam.com/csfmmph/news
https://www.chifpam.com/csfmmph/competitions
```

6. Contrôles à faire une fois indexé :
   - **Performances** → filtre « Requête » → chercher `csfmmph`.
   - **Améliorations** → les questions de `/csfmmph/institution` doivent apparaître
     comme éligibles aux résultats enrichis « FAQ ».
   - **Indexation → Pages** → aucune page CSFMMPH publique ne doit être « Exclue ».

Bing et DuckDuckGo : <https://www.bing.com/webmasters> → « Importer depuis Search Console ».
Cela couvre aussi DuckDuckGo et Yahoo.

## 2. Fiche Wikidata

À créer **après** l'indexation Google : Wikidata demande au moins une source
indépendante, et une fiche sans référence est supprimée.

Chercher d'abord `CSFMMPH` sur <https://www.wikidata.org> pour éviter un doublon.

**Créer l'élément** (`Special:NewItem`) :

| Champ | Valeur |
| --- | --- |
| Libellé (fr) | `CSFMMPH` |
| Libellé (en) | `CSFMMPH` |
| Alias (fr) | `Communauté Sakalakawèl de FC Mobile` · `CSF MMPH` |
| Alias (en) | `Sakalakawèl FC Mobile Community` |
| Description (fr) | `fédération numérique de football compétitif FC Mobile en Haïti` |
| Description (en) | `Haitian competitive FC Mobile football community` |

**Déclarations** (taper le libellé de la propriété, Wikidata propose l'identifiant) :

| Propriété | Valeur |
| --- | --- |
| `instance of` (P31) | `sports organization` (Q4438121) |
| `country` (P17) | `Haiti` (Q790) |
| `sport` (P641) | `association football` (Q2736) |
| `official website` (P856) | `https://www.chifpam.com/csfmmph` |
| `official name` (P1448) | `CSFMMPH` (langue fr) |
| `short name` (P1813) | `CSFMMPH` (langue fr) |

**Référence obligatoire** sur la déclaration `official website` :
« Ajouter une référence » → `reference URL` (P854) → `https://www.chifpam.com/csfmmph/institution`
→ `retrieved` (P813) → date du jour.

Ne pas renseigner `inception` (P571) tant qu'aucune date de fondation n'est publiée :
une date inventée est un motif de suppression.

Quand des profils officiels existent, ajouter `Instagram username` (P2003),
`X username` (P2002), `Facebook username` (P2013).

## 3. Profils sociaux

Le levier le plus fort pour un acronyme : une entité doit exister ailleurs que sur
son propre site.

1. Créer les comptes au nom exact `CSFMMPH` (ou `csfmmph` en identifiant).
2. Dans chaque bio, écrire le développement de l'acronyme mot pour mot :
   « CSFMMPH — Communauté Sakalakawèl de FC Mobile des meilleurs players d'Haïti »,
   puis le lien `https://www.chifpam.com/csfmmph`.
3. Mettre le même logo carré (`/icons/icon-512.svg`) partout.
4. Communiquer les URL pour les brancher sur le site.

Une fois les URL connues, ajouter dans Vercel (Production **et** Preview) :

```
NEXT_PUBLIC_CSF_SOCIAL=https://www.instagram.com/…,https://x.com/…,https://www.facebook.com/…
```

Elles alimentent automatiquement `sameAs` dans le graphe `SportsOrganization`
(`src/lib/csfmmph/institution.ts`). Aucun profil ne doit être inventé : la liste
vide est préférable à une URL fausse.

## 4. Liens entrants

Sans lien entrant, un acronyme reste invisible. Cibles concrètes, par ordre de
rendement :

- Discord et groupes FC Mobile haïtiens : publier le lien vers `/csfmmph/institution`.
- Créateurs de contenu FC Mobile (YouTube, TikTok) : mention en description.
- Presse et blogs sportifs haïtiens : un article sur le lancement de la fédération.
- Annuaires de communautés de jeux compétitifs.

Chaque mention doit écrire `CSFMMPH` **et** son développement : c'est l'association
des deux que les moteurs apprennent.

## 5. Délais réalistes

| Étape | Délai observé |
| --- | --- |
| Indexation après demande | 1 à 7 jours |
| Apparition sur la requête `csfmmph` | 1 à 4 semaines |
| Reconnaissance de l'entité (panneau, aperçu IA) | 1 à 6 mois, selon les signaux externes |

Le classement dépend des liens entrants et de la notoriété, pas du balisage.
Le balisage sert à être compris correctement une fois découvert.
