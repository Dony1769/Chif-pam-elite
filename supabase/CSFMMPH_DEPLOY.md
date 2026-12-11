# CSFMMPH — runbook de déploiement

> État : code et migrations prêts, **non appliqués à la base Supabase de production**.
> Toute migration doit être validée par le propriétaire avant exécution.

> Pour appliquer les migrations à un staging **depuis un téléphone et sans SQL Editor**,
> suivre `docs/CSFMMPH_STAGING_MOBILE.md` (workflow GitHub Actions + préflight + registre
> de migrations). Le présent runbook reste la référence de déploiement production.
>
> Pour un déploiement direct en production depuis un téléphone, suivre
> `docs/CSFMMPH_PRODUCTION_MOBILE.md` (sauvegarde, environnement protégé,
> préflight, migration, création du compte principal).

## 1. Préflight obligatoire

Exécuter d'abord `supabase/introspection/csfmmph_preflight.sql` dans le SQL Editor Supabase.
Vérifier :

- `auth.users` porte au moins un déclencheur ligne `INSERT`/`UPDATE` non interne ;
- chaque définition ne contient ni `WHEN`, ni `CONSTRAINT TRIGGER`.

La migration `20261210120500_csfmmph_auth_router.sql` échoue volontairement si ces
conditions ne sont pas réunies. Elle sauvegarde la définition d'origine de chaque
déclencheur dans `public.csf_auth_trigger_backup` avant toute modification.

## 2. Ordre d'application

1. `20261210120000_csfmmph_core_schema.sql`
2. `20261210120100_csfmmph_security.sql`
3. `20261210120200_csfmmph_rpcs_core.sql`
4. `20261210120300_csfmmph_rpcs_competition.sql`
5. `20261210120400_csfmmph_history.sql`
6. `20261210120500_csfmmph_auth_router.sql`
7. `20261210120600_csfmmph_storage.sql`
8. `20261210120700_csfmmph_participant_sync.sql`
9. `20261210120800_csfmmph_knockout_heap.sql`
10. `20261210120900_csfmmph_close_knockout.sql`

Appliquer avec `supabase db push` ou, migration par migration, via le SQL Editor.
Ne jamais appliquer la 6e sans avoir lu le résultat du préflight.

## 3. Variables d'environnement

Côté Next.js / Vercel :

| Variable | Rôle |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase existant |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé publique |
| `SUPABASE_SERVICE_ROLE_KEY` | **Serveur uniquement** : provisionnement, URL signées, contrôles de rôle |

La clé service role ne doit jamais être exposée au navigateur ni committée.

## 4. Stockage

La migration `20261210120600_csfmmph_storage.sql` crée cinq buckets publics :

- `csf-avatars`
- `csf-participation-logos`
- `csf-championship-logos`
- `csf-trophy-assets`
- `csf-news-images`

Les téléversements passent exclusivement par `POST /api/csfmmph/uploads/sign`
(URL signée, 2 Mo maximum, JPEG/PNG/WebP). Aucune politique d'écriture directe
n'est accordée à `anon` ou `authenticated` sur `storage.objects`.

## 5. Provisionnement des deux ADM principaux

Créer les deux comptes avec le script serveur, jamais depuis l'interface :

```bash
NEXT_PUBLIC_SUPABASE_URL=... \
SUPABASE_SERVICE_ROLE_KEY=... \
CSF_PRINCIPAL_1_EMAIL=... CSF_PRINCIPAL_1_PASSWORD=... CSF_PRINCIPAL_1_NICKNAME=... \
CSF_PRINCIPAL_2_EMAIL=... CSF_PRINCIPAL_2_PASSWORD=... CSF_PRINCIPAL_2_NICKNAME=... \
node scripts/csfmmph-bootstrap-principals.mjs
```

Le script :

- crée les comptes Auth avec `app: "csfmmph"` (le routeur provisionne `csf_members`) ;
- refuse de rattacher un compte Auth existant sans profil CSFMMPH ;
- attribue le rôle `principal` une seule fois ;
- ne journalise aucun mot de passe.

Aucune auto-attribution de rôle principal n'est possible depuis l'application.

## 6. Vérifications après déploiement

1. Créer un compte de test sur `/csfmmph/register`.
2. Vérifier : 1 ligne `auth.users`, 1 ligne `csf_members`, **0** ligne `profiles`.
3. Créer un compte ChifPam de test : 1 ligne `profiles`, **0** ligne `csf_members`.
4. Se connecter à `/csfmmph/login` avec le compte CSF.
5. Tenter de se connecter à `/connexion` (ChifPam) avec le compte CSF : refus attendu.
6. Créer un championnat, un format, une saison, des participants, un calendrier.
7. Saisir puis valider un résultat : le classement doit se mettre à jour.
8. Clôturer la saison : archive, trophées et records générés une seule fois.
9. Relancer la clôture : aucun doublon de trophée.
10. Vérifier `robots.txt` (`Disallow: /csfmmph`) et la balise `noindex` sur `/csfmmph`.

## 7. Tests locaux

Moteurs de compétition (sans base) :

```bash
npm run test -- src/lib/csfmmph/tests/unit
```

Suite SQL complète (PostgreSQL 15, harnais Supabase simulé) :

```bash
psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_functional.sql
```

La suite couvre : séparation des inscriptions, unicité des pseudonymes, parcours
complet de saison, classement, clôture idempotente, refus des rôles non autorisés,
périmètre des ADM de championnat, protection des archives et RLS anonyme.

## 8. Rollback du routeur d'inscription

```bash
psql -v ON_ERROR_STOP=1 -f supabase/scripts/csfmmph_rollback_auth_router.sql
```

Le script restaure tous les déclencheurs ChifPam d'origine depuis
`public.csf_auth_trigger_backup`, puis retire le déclencheur CSFMMPH.

## 9. Limites connues à ce stade

- Les e-mails de confirmation utilisent le modèle Supabase par défaut ; personnaliser
  le template si nécessaire.
- Les notifications sont internes à la plateforme (pas d'e-mail transactionnel).
- La génération des phases finales après une phase de groupes est manuelle :
  le moteur produit les groupes, puis l'ADM génère le tableau final avec les qualifiés.
- Le changement de pseudonyme est journalisé et conserve l'ancien identifiant.
- Les archives sont immuables pour les ADM ordinaires ; une correction exceptionnelle
  exige le rôle principal et produit une entrée d'audit.

## 10. Historique des migrations normalisé (11 décembre 2026)

Le premier baseline a enregistré les 62 versions locales sans retirer les 57 anciennes
versions distantes, qui ne correspondaient à aucun fichier du dépôt. Supabase a donc
refusé le déploiement :

```text
Remote migration versions not found in local migrations directory.
```

L'historique `supabase_migrations.schema_migrations` a été purgé puis réamorcé avec les
62 migrations déjà appliquées. Contrôle attendu :

```sql
select count(*) from supabase_migrations.schema_migrations; -- 62
```

Restent à appliquer 32 migrations, dans cet ordre :

1. `20261210120500_csfmmph_auth_router.sql`
2. `20261210120600_csfmmph_storage.sql`
3. `20261210120700_csfmmph_participant_sync.sql`
4. `20261210120800_csfmmph_knockout_heap.sql`
5. `20261210120900_csfmmph_close_knockout.sql`
6. `20261211100000_csfmmph_competition_engine_schema.sql`
7. `20261211101000_csfmmph_competition_engine_core.sql`
8. `20261211101050_csfmmph_competition_engine_formats.sql`
9. `20261211101100_csfmmph_competition_engine_seasons.sql`
10. `20261211101150_csfmmph_competition_engine_clubs.sql`
11. `20261211101200_csfmmph_competition_engine_applications.sql`
12. `20261211101250_csfmmph_applications_decisions.sql`
13. `20261211101260_csfmmph_participants_admin.sql`
14. `20261211101300_csfmmph_competition_engine_phases.sql`
15. `20261211101400_csfmmph_tie_advance.sql`
16. `20261211101410_csfmmph_results_v2.sql`
17. `20261211101420_csfmmph_results_corrections.sql`
18. `20261211101500_csfmmph_phase_standings.sql`
19. `20261211101600_csfmmph_podium_final_ranking.sql`
20. `20261211101700_csfmmph_qualification_rules.sql`
21. `20261211101710_csfmmph_qualification_placement.sql`
22. `20261211101720_csfmmph_apply_qualifications.sql`
23. `20261211101800_csfmmph_archive_payload.sql`
24. `20261211101810_csfmmph_season_awards.sql`
25. `20261211101820_csfmmph_close_season_v2.sql`
26. `20261211101900_csfmmph_archive_lock_exception.sql`
27. `20261211101950_csfmmph_phase_completion.sql`
28. `20261211102000_csfmmph_close_season_ordering.sql`
29. `20261211102010_csfmmph_tie_advance_side.sql`
30. `20261211102020_csfmmph_placement_fixtures.sql`
31. `20261211102030_csfmmph_podium_third_place.sql`
32. `20261211102040_csfmmph_apply_qualifications_member.sql`

Un push sur `main` déclenche l'intégration Supabase. Après application, le compteur doit
passer à **94**. Vérifier ensuite l'existence de `csf_season_podium`, `csf_sync_participants`,
`csf_add_knockout_fixtures`, `csf_create_season_v2`, `csf_close_season_v2` et
`csf_season_final_ranking`.

La première tentative après la remise à plat a échoué sur le préflight du routeur
d'inscription : la branche de prévisualisation signalait quatre déclencheurs sur
`auth.users`, pas un. `20261210120500_csfmmph_auth_router.sql` cloisonne désormais chaque
déclencheur ligne `INSERT`/`UPDATE` et sauvegarde sa définition d'origine. En production,
trois déclencheurs ChifPam sont cloisonnés ; le rollback restaure l'ensemble.
