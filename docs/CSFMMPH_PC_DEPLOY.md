# CSFMMPH — déploiement production depuis un PC

## 1. Préparer le fichier local

```bash
cp .env.csfmmph.example .env.local
```

Remplir `.env.local` :

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `CSFMMPH_DB_URL` : `Project Settings → Database → Connection string → URI`
- `CSF_PRINCIPAL_1_EMAIL`
- `CSF_PRINCIPAL_1_PASSWORD`
- `CSF_PRINCIPAL_1_NICKNAME=HUIKLOM`

`.env.local` est ignoré par git. Vérifier d'abord qu'une sauvegarde Supabase
récente existe.

## 2. Préflight

Dans Git Bash, WSL ou macOS/Linux :

```bash
set -a
. ./.env.local
set +a
bash scripts/csfmmph-apply-migrations.sh preflight
```

Lire `/tmp/csfmmph-preflight.txt`. Si le préflight échoue, arrêter.

## 3. Appliquer les migrations

```bash
CSFMMPH_TARGET=production \
CSFMMPH_CONFIRM=APPLIQUER-PRODUCTION \
bash scripts/csfmmph-apply-migrations.sh apply
```

## 4. Créer le compte principal

```bash
node --env-file=.env.local scripts/csfmmph-bootstrap-principals.mjs
```

Le script refuse de rattacher un compte Auth existant qui n'a pas déjà un profil
CSFMMPH. Il ne journalise jamais le mot de passe.

## 5. Vérifier

1. Lancer l'application avec les variables de `.env.local`.
2. Se connecter sur `/csfmmph/login`.
3. Vérifier l'accès à `/csfmmph/admin`.
4. Changer le mot de passe après la première connexion.
