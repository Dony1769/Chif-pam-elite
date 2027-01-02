#!/usr/bin/env bash
# Vérification locale des migrations CSFMMPH.
#
# Crée une base jetable, applique le shim Supabase (auth/storage/rôles), rejoue
# toutes les migrations CSFMMPH dans l'ordre, puis exécute les tests SQL.
#
#   sudo service postgresql start
#   scripts/csfmmph-verify-local.sh
#
# Variables : CSFMMPH_VERIFY_DB (défaut csfmmph_verify), PGUSER (défaut postgres).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB="${CSFMMPH_VERIFY_DB:-csfmmph_verify}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

if [[ "$(id -u)" -eq 0 ]]; then
  AS_PG=()
else
  AS_PG=(sudo -u "${PGUSER:-postgres}")
fi

echo "· Base jetable $DB"
"${AS_PG[@]}" psql -X -q -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$DB'" >/dev/null 2>&1 || true
"${AS_PG[@]}" dropdb --if-exists "$DB"
"${AS_PG[@]}" createdb "$DB"

echo "· Shim Supabase"
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/scripts/local_shim.sql"

echo "· Migrations CSFMMPH"
for file in $(ls "$ROOT_DIR"/supabase/migrations/*csfmmph*.sql | sort); do
  printf '  %s\n' "$(basename "$file")"
  "${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$file"
done

# csfmmph_functional.sql suppose le schéma ChifPam complet (public.profiles) :
# il s'exécute sur la base réelle, pas sur ce shim.
echo "· Tests SQL"
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_admin_hierarchy.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_auto_lifecycle.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_live_results.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_season_clubs_seed.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_season_clubs_rls.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_champions_league.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_push_service.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_match_stats.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_ballon_dor.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_ballon_dor_spotlight.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_ballon_dor_auto.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_ballon_dor_special_accumulate.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_value_v2.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_ballon_dor_nominee_stats.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_edition_honours.sql" | grep -E '^ OK'
"${AS_PG[@]}" "${PSQL[@]}" -d "$DB" -f "$ROOT_DIR/supabase/tests/csfmmph_club_logo_auto.sql" | grep -E '^ OK'
echo "Terminé."
