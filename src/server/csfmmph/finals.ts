import type { SupabaseClient } from '@supabase/supabase-js';
import {
  EMPTY_FINAL_INDEX,
  indexFinalPhases,
  mergeFinalIndexes,
  type FinalIndex,
  type FinalPhaseRow,
} from '@/lib/csfmmph/finals';

type FinalIndexScope = {
  seasonIds?: (string | null | undefined)[];
  championshipIds?: (string | null | undefined)[];
};

/**
 * Charge les phases éliminatoires des saisons et championnats demandés : une
 * seule requête par périmètre, sur une table publique de quelques lignes.
 */
export async function loadFinalIndex(db: SupabaseClient, scope: FinalIndexScope): Promise<FinalIndex> {
  const seasonIds = Array.from(new Set((scope.seasonIds ?? []).filter((id): id is string => Boolean(id))));
  const championshipIds = Array.from(
    new Set((scope.championshipIds ?? []).filter((id): id is string => Boolean(id))),
  );
  if (seasonIds.length === 0 && championshipIds.length === 0) return EMPTY_FINAL_INDEX;

  const [bySeason, byChampionship] = await Promise.all([
    seasonIds.length > 0
      ? db.from('csf_season_phases').select('season_id, phase_type').in('season_id', seasonIds)
      : Promise.resolve({ data: [] as FinalPhaseRow[] }),
    championshipIds.length > 0
      ? db
        .from('csf_season_phases')
        .select('season_id, phase_type, csf_seasons!inner(championship_id)')
        .in('csf_seasons.championship_id', championshipIds)
      : Promise.resolve({ data: [] as FinalPhaseRow[] }),
  ]);

  return mergeFinalIndexes(
    indexFinalPhases(bySeason.data as FinalPhaseRow[] | null),
    indexFinalPhases(byChampionship.data as FinalPhaseRow[] | null),
  );
}
