# CSFMMPH — déploiement production depuis un téléphone

Ce guide applique les migrations CSFMMPH à la base **de production**, puis crée
le compte principal `HUIKLOM`. Il se pilote depuis GitHub sur téléphone.

> Cette opération modifie la base réelle. Elle est protégée par une confirmation
> explicite et par l'environnement GitHub `csfmmph-production`.

## 1. Vérifier la sauvegarde

Dans Supabase : **Database → Backups**.

- Vérifier qu'une sauvegarde récente existe.
- Si aucune sauvegarde n'est disponible, ne pas lancer le déploiement.
- Le workflow crée aussi un export du **schéma** avant migration, mais cet export
  ne contient pas les données des utilisateurs.

## 2. Créer l'environnement GitHub

Dans `Dony1769/Chif-pam-elite` :

1. **Settings → Environments → New environment**.
2. Nom : `csfmmph-production`.
3. Ajouter une règle **Required reviewers** et se choisir comme reviewer.
4. Ajouter les secrets suivants :

| Secret | Valeur |
| --- | --- |
| `SUPABASE_PRODUCTION_DB_URL` | Chaîne PostgreSQL de production |
| `SUPABASE_PRODUCTION_URL` | URL du projet Supabase |
| `SUPABASE_PRODUCTION_SERVICE_ROLE_KEY` | Clé service role |
| `CSF_PRINCIPAL_1_EMAIL` | `huiklomgalvez@gmail.com` |
| `CSF_PRINCIPAL_1_PASSWORD` | Le mot de passe choisi |
| `CSF_PRINCIPAL_1_NICKNAME` | `HUIKLOM` |

Les valeurs ne doivent jamais être écrites dans le dépôt ni dans le chat.

## 3. Préflight

1. **Actions → CSFMMPH · production → Run workflow**.
2. `action` : `preflight`.
3. Lancer, puis lire le rapport `csfmmph-preflight.txt`.

Le préflight doit confirmer :

- au moins un déclencheur ligne `INSERT`/`UPDATE` sur `auth.users` ;
- l'absence de tables `csf_*` ou un registre de migrations cohérent ;
- l'accès à `public.profiles` et aux objets ChifPam nécessaires.

Si le préflight échoue, ne pas lancer `deploy`.

## 4. Déploiement et création du compte

1. Relancer **CSFMMPH · production**.
2. `action` : `deploy`.
3. `confirmation` : `APPLIQUER-PRODUCTION`.
4. Valider la demande de l'environnement protégé.
5. Attendre la fin.

Le workflow :

- exporte le schéma avant modification ;
- applique uniquement les fichiers `supabase/migrations/*csfmmph*.sql` ;
- enregistre chaque migration dans `csfmmph_migration_ledger` ;
- crée le compte Auth avec `app: "csfmmph"` ;
- laisse le routeur créer le profil `csf_members` ;
- attribue le rôle `principal` à `HUIKLOM`.

## 5. Vérifier le compte

1. Ouvrir `/csfmmph/login`.
2. Se connecter avec l'email et le mot de passe du principal 1.
3. Vérifier l'accès à `/csfmmph/admin`.
4. Changer le mot de passe après la première connexion.

Si le message indique que le compte existe déjà sans profil CSFMMPH, cela signifie
que l'email est déjà utilisé par ChifPam. Dans ce cas, le script s'arrête
volontairement : utiliser une autre adresse ou valider une procédure de liaison
sécurisée séparée.

## 6. En cas d'échec

- Lire les logs du workflow et l'artefact `csfmmph-production-*`.
- Ne pas supprimer une ligne du registre de migrations sans sauvegarde.
- Un fichier en statut `failed` ou `running` bloque volontairement la reprise.
- Les migrations déjà appliquées ne sont jamais rejouées.
