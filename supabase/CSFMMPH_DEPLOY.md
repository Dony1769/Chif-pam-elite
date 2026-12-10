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

- `auth.users` porte **un seul** déclencheur non interne ;
- ce déclencheur est un déclencheur de ligne `INSERT` (`BEFORE` ou `AFTER`) ;
- sa définition ne contient ni `WHEN`, ni `CONSTRAINT TRIGGER`.

La migration `20261210120500_csfmmph_auth_router.sql` échoue volontairement si ces
conditions ne sont pas réunies. Elle sauvegarde la définition d'origine dans
`public.csf_auth_trigger_backup` avant toute modification.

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

Le script restaure le déclencheur ChifPam d'origine depuis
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
