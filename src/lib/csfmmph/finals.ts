/**
 * Une finale n'existe que dans une compétition à phase éliminatoire : un titre
 * de ligue se gagne au classement, jamais en finale. Seules les distinctions
 * d'une saison (ou d'un championnat) dotée d'une phase `knockout` / `playoff`
 * comptent donc comme finale.
 */
export const FINAL_PHASE_TYPES = ['knockout', 'playoff'] as const;

export type FinalPhaseRow = {
  season_id: string | null;
  phase_type: string | null;
  csf_seasons?: { championship_id: string | null } | { championship_id: string | null }[] | null;
};

export type FinalIndex = {
  seasons: ReadonlySet<string>;
  championships: ReadonlySet<string>;
};

export const EMPTY_FINAL_INDEX: FinalIndex = {
  seasons: new Set<string>(),
  championships: new Set<string>(),
};

function championshipOf(row: FinalPhaseRow): string | null {
  const relation = Array.isArray(row.csf_seasons) ? row.csf_seasons[0] : row.csf_seasons;
  return relation?.championship_id ?? null;
}

export function indexFinalPhases(rows: readonly FinalPhaseRow[] | null | undefined): FinalIndex {
  const seasons = new Set<string>();
  const championships = new Set<string>();
  for (const row of rows ?? []) {
    if (!FINAL_PHASE_TYPES.includes(row.phase_type as (typeof FINAL_PHASE_TYPES)[number])) continue;
    if (row.season_id) seasons.add(row.season_id);
    const championshipId = championshipOf(row);
    if (championshipId) championships.add(championshipId);
  }
  return { seasons, championships };
}

export function mergeFinalIndexes(...indexes: FinalIndex[]): FinalIndex {
  const seasons = new Set<string>();
  const championships = new Set<string>();
  for (const index of indexes) {
    index.seasons.forEach((season) => seasons.add(season));
    index.championships.forEach((championship) => championships.add(championship));
  }
  return { seasons, championships };
}

/** Champion ou finaliste d'une saison qui s'est jouée jusqu'à une finale. */
export function isFinalAward(
  award: { season_id?: string | null; csf_trophies?: { category?: string | null } | null },
  index: FinalIndex,
): boolean {
  const category = award.csf_trophies?.category;
  if (category !== 'title' && category !== 'runner_up') return false;
  return Boolean(award.season_id && index.seasons.has(award.season_id));
}

/**
 * Un championnat se décide par une finale quand son format est une coupe ou une
 * compétition spéciale, ou quand l'une de ses saisons a une phase éliminatoire
 * (cas de la Ligue des Champions, `kind = 'league'`).
 */
export function championshipHasFinal(
  championshipId: string | null | undefined,
  kind: string | null | undefined,
  index: FinalIndex,
): boolean {
  if (kind === 'cup' || kind === 'special') return true;
  return Boolean(championshipId && index.championships.has(championshipId));
}
