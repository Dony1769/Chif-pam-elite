#!/usr/bin/env bash
# Applique uniquement les migrations CSFMMPH à la base cible.
# Aucune migration ChifPam ou FC Career n'est lue par ce script.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATION_DIR="$ROOT_DIR/supabase/migrations"
PREFLIGHT_SQL="$ROOT_DIR/supabase/introspection/csfmmph_preflight.sql"
REPORT="${CSFMMPH_REPORT:-/tmp/csfmmph-preflight.txt}"
ACTION="${1:-preflight}"
DB_URL="${CSFMMPH_DB_URL:-${SUPABASE_STAGING_DB_URL:-}}"
TARGET="${CSFMMPH_TARGET:-staging}"

case "$TARGET" in
  staging) EXPECTED_CONFIRM="APPLIQUER-STAGING" ;;
  production) EXPECTED_CONFIRM="APPLIQUER-PRODUCTION" ;;
  *) echo "ERREUR : CSFMMPH_TARGET inconnu ($TARGET)." >&2; exit 1 ;;
esac

if [[ -z "$DB_URL" ]]; then
  echo "ERREUR : aucune chaîne PostgreSQL fournie (CSFMMPH_DB_URL)." >&2
  echo "Utilisez la chaîne de connexion PostgreSQL de la base cible." >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "ERREUR : psql est introuvable." >&2
  exit 1
fi

PSQL=(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q)
PSQL_VALUE=(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -A -t)

if ! "${PSQL[@]}" -c "select 1" >/dev/null 2>&1; then
  echo "ERREUR : connexion PostgreSQL impossible. Vérifiez SUPABASE_STAGING_DB_URL." >&2
  exit 1
fi

LEDGER_EXISTS="$("${PSQL_VALUE[@]}" -c "select to_regclass('public.csfmmph_migration_ledger') is not null" 2>/dev/null || true)"
if [[ "$LEDGER_EXISTS" == "t" ]]; then
  echo "CSFMMPH · préflight informatif (registre détecté)"
  "${PSQL[@]}" -f "$PREFLIGHT_SQL" > "$REPORT" || true
  echo "Rapport : $REPORT"
else
  echo "CSFMMPH · préflight en lecture seule"
  "${PSQL[@]}" -f "$PREFLIGHT_SQL" > "$REPORT"
  TRIGGER_ELIGIBLE="$("${PSQL_VALUE[@]}" -c "
    select count(*)
    from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and not t.tgisinternal
      and (t.tgtype & 1) <> 0
      and (t.tgtype & 20) <> 0
  ")"
  if [[ -z "$TRIGGER_ELIGIBLE" || "$TRIGGER_ELIGIBLE" -lt 1 ]]; then
    echo "ERREUR : aucun déclencheur ligne INSERT/UPDATE sur auth.users ; le cloisonnement d'inscription est impossible." >&2
    echo "Rapport : $REPORT" >&2
    exit 1
  fi
  echo "Préflight OK · $TRIGGER_ELIGIBLE déclencheur(s) ligne INSERT/UPDATE sur auth.users"
  echo "Rapport : $REPORT"
fi

if [[ "$ACTION" == "preflight" ]]; then
  exit 0
fi

if [[ "$ACTION" != "apply" ]]; then
  echo "ERREUR : action inconnue '$ACTION' (preflight ou apply)." >&2
  exit 1
fi

if [[ "${CSFMMPH_CONFIRM:-}" != "$EXPECTED_CONFIRM" ]]; then
  echo "ERREUR : confirmation absente ou incorrecte." >&2
  echo "Définissez CSFMMPH_CONFIRM=$EXPECTED_CONFIRM pour appliquer les migrations." >&2
  exit 1
fi

mapfile -t MIGRATIONS < <(find "$MIGRATION_DIR" -maxdepth 1 -type f -name '*csfmmph*.sql' | sort)
if [[ "${#MIGRATIONS[@]}" -eq 0 ]]; then
  echo "ERREUR : aucune migration CSFMMPH trouvée." >&2
  exit 1
fi

LEDGER_EXISTS="$("${PSQL_VALUE[@]}" -c "select to_regclass('public.csfmmph_migration_ledger') is not null")"
if [[ "$LEDGER_EXISTS" != "t" ]]; then
  CSF_TABLES="$("${PSQL_VALUE[@]}" -c "
    select count(*) from pg_tables
    where schemaname = 'public' and tablename like 'csf\\_%'
  ")"
  if [[ "$CSF_TABLES" != "0" ]]; then
    echo "ERREUR : des tables CSFMMPH existent déjà sans registre de migrations." >&2
    echo "Le script refuse de deviner l'état d'une base partiellement migrée." >&2
    exit 1
  fi
  "${PSQL[@]}" -c "
    create table public.csfmmph_migration_ledger (
      filename text primary key,
      checksum text not null,
      status text not null check (status in ('running', 'applied', 'failed')),
      applied_at timestamptz,
      updated_at timestamptz not null default now()
    );
  "
  echo "Registre de migrations créé."
fi

for file in "${MIGRATIONS[@]}"; do
  filename="$(basename "$file")"
  checksum="$(sha256sum "$file" | awk '{print $1}')"
  row="$("${PSQL_VALUE[@]}" -c "
    select coalesce(status, '') || '|' || coalesce(checksum, '')
    from public.csfmmph_migration_ledger where filename = '$filename'
  ")"
  status="${row%%|*}"
  recorded_checksum="${row#*|}"

  if [[ "$status" == "applied" ]]; then
    if [[ "$recorded_checksum" != "$checksum" ]]; then
      echo "ERREUR : $filename a changé après son application (checksum différent)." >&2
      exit 1
    fi
    echo "Déjà appliquée · $filename"
    continue
  fi

  if [[ "$status" == "running" || "$status" == "failed" ]]; then
    echo "ERREUR : $filename est en statut '$status'. Intervention requise." >&2
    exit 1
  fi

  "${PSQL[@]}" -c "
    insert into public.csfmmph_migration_ledger (filename, checksum, status)
    values ('$filename', '$checksum', 'running');
  "
  echo "Application · $filename"
  if "${PSQL[@]}" -f "$file"; then
    "${PSQL[@]}" -c "
      update public.csfmmph_migration_ledger
      set status = 'applied', applied_at = now(), updated_at = now()
      where filename = '$filename';
    "
  else
    "${PSQL[@]}" -c "
      update public.csfmmph_migration_ledger
      set status = 'failed', updated_at = now()
      where filename = '$filename';
    " || true
    echo "ÉCHEC · $filename" >&2
    exit 1
  fi
done

echo "Terminé · ${#MIGRATIONS[@]} migration(s) CSFMMPH vérifiée(s)."
