# CSFMMPH — appliquer les migrations depuis un téléphone

Le **staging** est une copie isolée de la base Supabase, réservée aux tests. Il
permet de vérifier les migrations et l'interface sans toucher aux comptes, aux
données ChifPam ou aux données de production. Ce n'est pas un nouvel abonnement
obligatoire : c'est un environnement de préproduction.

Ce guide applique uniquement les migrations **CSFMMPH** à cette copie.
Il n'utilise pas le SQL Editor de Supabase et ne demande pas d'écrire ou de modifier
du SQL.

Le chemin recommandé depuis un téléphone est GitHub Actions : deux boutons, un
rapport de préflight, puis une confirmation explicite avant l'application.

> Ne jamais lancer ce workflow avec la chaîne de connexion de production.
> La base cible doit être un clone ou une branche de staging dont le schéma
> ChifPam existe déjà (`public.profiles`, `auth.users`, etc.).

## 1. Préparer la base de staging

Dans le tableau de bord Supabase :

1. Créer un projet de staging, ou une branche de staging issue de la production.
2. Vérifier que le schéma ChifPam est présent : table `public.profiles`, schéma
   `auth`, schéma `storage`.
3. Vérifier que `public.csf_*` est vide. Si des tables CSFMMPH existent déjà,
   ne pas lancer l'application : demander un audit de l'état partiel.
4. Récupérer la chaîne de connexion PostgreSQL :
   **Project Settings → Database → Connection string → URI**.
   Utiliser la connexion directe pour les migrations. Ne pas utiliser la clé
   anon à la place de cette URL.

La chaîne ressemble à :

```text
postgresql://postgres:VOTRE_MOT_DE_PASSE@db.xxxxxxxxxxxx.supabase.co:5432/postgres
```

Ne jamais coller cette URL dans une issue, un message ou un fichier du dépôt.

## 2. Configurer GitHub une seule fois

### 2.1 Créer l’environnement protégé

Depuis GitHub sur téléphone, ouvrir le dépôt `Dony1769/Chif-pam-elite` :

1. **Settings → Environments → New environment**.
2. Nom : `csfmmph-staging`.
3. Ajouter une règle de protection **Required reviewers** et se choisir comme
   reviewer. Ainsi, même un clic accidentel demande une validation.
4. Dans cet environnement, ajouter le secret :
   - `SUPABASE_STAGING_DB_URL` = la chaîne PostgreSQL de staging.

### 2.2 Créer les secrets du bootstrap (facultatif, pour les ADM)

Toujours dans l’environnement `csfmmph-staging`, ajouter :

- `SUPABASE_STAGING_URL` : URL du projet Supabase de staging.
- `SUPABASE_STAGING_SERVICE_ROLE_KEY` : clé service role de staging.
- `CSF_STAGING_PRINCIPAL_1_EMAIL`
- `CSF_STAGING_PRINCIPAL_1_PASSWORD`
- `CSF_STAGING_PRINCIPAL_1_NICKNAME`
- `CSF_STAGING_PRINCIPAL_2_EMAIL`
- `CSF_STAGING_PRINCIPAL_2_PASSWORD`
- `CSF_STAGING_PRINCIPAL_2_NICKNAME`

La clé service role reste exclusivement dans les secrets GitHub. Elle ne doit
jamais être mise dans une variable `NEXT_PUBLIC_*`.

## 3. Lancer le préflight depuis le téléphone

1. Ouvrir le dépôt GitHub sur le téléphone.
2. Aller dans **Actions**.
3. Choisir **CSFMMPH · migrations staging**.
4. Appuyer sur **Run workflow**.
5. Choisir la branche qui contient ce guide.
6. `action` : `preflight`.
7. Laisser `confirmation` vide.
8. Lancer, puis ouvrir l’exécution.
9. Télécharger l’artefact `csfmmph-preflight-*` et lire le rapport.

Le préflight vérifie notamment :

- au moins un déclencheur ligne `INSERT`/`UPDATE` sur `auth.users` ;
- la présence des objets ChifPam nécessaires ;
- l’absence de tables `csf_*` avant la première migration.

Si le préflight échoue, ne pas lancer `apply`.

## 4. Appliquer les migrations

1. Retourner dans **Actions → CSFMMPH · migrations staging → Run workflow**.
2. `action` : `apply`.
3. `confirmation` : saisir exactement `APPLIQUER-STAGING`.
4. Lancer et attendre la fin.

Le script :

- ne lit que les fichiers `supabase/migrations/*csfmmph*.sql` ;
- ignore toutes les migrations ChifPam et FC Career ;
- applique les fichiers dans l’ordre des noms ;
- enregistre chaque fichier dans `public.csfmmph_migration_ledger` ;
- refuse de rejouer un fichier déjà appliqué ;
- refuse de continuer si un fichier est en échec ou si son empreinte a changé.

Un deuxième lancement avec la même confirmation doit afficher
« Déjà appliquée » pour chaque fichier et ne rien modifier.

## 5. Vérifier après application

Depuis Supabase, sans SQL Editor :

1. **Table Editor** : vérifier la présence des tables `csf_*`.
2. **Database → Triggers** ou **Auth → Triggers** : vérifier les deux
   déclencheurs attendus sur `auth.users` :
   - le déclencheur ChifPam, désormais limité aux comptes non CSFMMPH ;
   - `csf_provision_member_after`, limité aux comptes `app = "csfmmph"`.
3. **Storage** : vérifier les buckets `csf-*`.
4. **Database → Functions** : vérifier les fonctions `csf_*`.

## 6. Brancher l’application de staging

Dans Vercel, sur le projet de staging (ou dans l’environnement **Preview**) :

- `NEXT_PUBLIC_SUPABASE_URL` = URL Supabase staging ;
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` = clé anon staging ;
- `SUPABASE_SERVICE_ROLE_KEY` = clé service role staging.

Ne jamais placer ces valeurs dans l’environnement **Production** si le projet
Vercel sert aussi ChifPam en production.

Redéployer un preview, puis ouvrir `/csfmmph`.

## 7. Créer les deux ADM principaux de staging

Une fois les migrations appliquées et les secrets de bootstrap renseignés :

1. **Actions → CSFMMPH · bootstrap ADM staging → Run workflow**.
2. `confirmation` : saisir `CREER-ADM-STAGING`.
3. Lancer.

Le script crée les comptes Auth avec `app: "csfmmph"`, laisse le routeur créer
les profils `csf_members`, puis attribue le rôle `principal`. Il ne journalise
aucun mot de passe.

Pour créer un seul compte principal, ne renseigner que les secrets du principal 1.
Le script ignore le principal 2 lorsque son email est vide.

## 8. Tests d’interface à faire ensuite

Sur le preview de staging, connecté puis déconnecté :

1. `/csfmmph` : la page d’accueil se charge sans erreur.
2. `/csfmmph/register` : créer un compte CSFMMPH.
3. Vérifier qu’aucun profil ChifPam n’est créé.
4. `/csfmmph/login` : se connecter avec ce compte.
5. `/csfmmph/championships` : créer un championnat avec un ADM principal.
6. Créer un format, une saison, sélectionner des players, générer le calendrier.
7. Saisir et valider un résultat ; vérifier le classement.
8. Clôturer la saison ; vérifier archive, trophées et podium.
9. Relancer la clôture ; vérifier l’absence de doublon.
10. Tester les profils publics, le palmarès, les records et le Hall of Fame.
11. Tester sur un téléphone Android/Chrome : navigation basse, menu « Plus »,
    tableaux, modales et formulaires.

Le smoke test mobile peut être lancé depuis un Codespace :

```bash
npm install --no-save playwright-core
CSFMMPH_BASE_URL='https://votre-preview.vercel.app' \
  node scripts/csfmmph-ui-smoke.mjs
```

Il vérifie les routes publiques, l’absence de débordement horizontal, le menu
mobile et, si `CSF_SMOKE_EMAIL` / `CSF_SMOKE_PASSWORD` sont fournis, la connexion
au tableau de bord. Il ne crée aucune donnée.

## 9. Dépannage

### `SUPABASE_STAGING_DB_URL est vide`

Le secret n’est pas défini dans l’environnement `csfmmph-staging`, ou
l’environnement n’a pas été sélectionné.

### `connexion PostgreSQL impossible`

Vérifier l’URL, le mot de passe, le port et l’accès réseau Supabase. Utiliser la
connexion directe, pas la clé anon.

### `déclencheur(s) non interne(s) sur auth.users ; 1 attendu`

Le préflight a détecté un état inattendu. Ne pas forcer. Examiner le rapport et
demander un audit.

### `des tables CSFMMPH existent déjà sans registre`

La base a été migrée partiellement ou manuellement. Le script refuse de deviner
l’état. Il faut auditer et décider explicitement de la reprise.

### Un fichier est en statut `failed` ou `running`

Le script s’arrête volontairement. Lire les logs de l’exécution, corriger la
cause, puis demander une reprise contrôlée. Ne pas supprimer la ligne du registre
sans sauvegarde.

## 10. Alternative terminal (Codespaces)

Si GitHub Actions n’est pas disponible, ouvrir un Codespace sur le dépôt et
lancer, sans écrire de SQL :

```bash
export SUPABASE_STAGING_DB_URL='postgresql://...'
bash scripts/csfmmph-apply-migrations.sh preflight
```

Puis, après lecture du rapport :

```bash
export CSFMMPH_CONFIRM='APPLIQUER-STAGING'
bash scripts/csfmmph-apply-migrations.sh apply
```

Les migrations de production ne doivent jamais être lancées depuis ce guide.
