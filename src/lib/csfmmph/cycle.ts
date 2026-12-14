import { DEFAULT_TIEBREAKERS, type FormatPlanPhase } from './formats';

/** Ligue des Champions : 24 players, 6 groupes de 4, 16 qualifiés pour les 8es. */
export const CHAMPIONS_LEAGUE = {
  teams: 24,
  groups: 6,
  groupSize: 4,
  qualifiersPerGroup: 2,
  bestThirds: 4,
  directPerLeague: 4,
  knockoutSize: 16,
} as const;

/** Barrage Ligue des Champions : le 5e de chaque ligue, les 4 premiers rejoignent la LdC. */
export const BARRAGE = {
  teams: 5,
  qualifiers: 4,
  name: 'Barrage Ligue des Champions',
  slug: 'barrage-ligue-des-champions',
} as const;

export function barragePlan() {
  return cyclePlan('league_single');
}

export type CycleFormat = {
  id: string;
  label: string;
  capacity: number;
  matchdays: number;
  note: string;
};

export const CYCLE_FORMATS: CycleFormat[] = [
  { id: 'premier_league', label: 'Premier League', capacity: 20, matchdays: 38, note: '20 players · 38 journées' },
  { id: 'la_liga', label: 'La Liga', capacity: 20, matchdays: 38, note: '20 players · 38 journées' },
  { id: 'serie_a', label: 'Serie A', capacity: 20, matchdays: 38, note: '20 players · 38 journées' },
  { id: 'bundesliga', label: 'Bundesliga', capacity: 18, matchdays: 34, note: '18 players · 34 journées' },
  { id: 'ligue_1', label: 'Ligue 1', capacity: 18, matchdays: 34, note: '18 players · 34 journées' },
];

export function getCycleFormat(id: string | null | undefined): CycleFormat {
  return CYCLE_FORMATS.find((format) => format.id === id) ?? CYCLE_FORMATS[0];
}

export function validateCycleConfig(input: {
  capacity: number;
  direct: number;
  playoff: number;
}): string | null {
  const { capacity, direct, playoff } = input;
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 128) {
    return 'La capacité doit être un nombre entier entre 2 et 128.';
  }
  if (!Number.isInteger(direct) || direct < 0) {
    return 'Le nombre de qualifiés directs est invalide.';
  }
  if (!Number.isInteger(playoff) || playoff < 0 || playoff > 1) {
    return 'Le barrage accepte zéro ou un player par ligue.';
  }
  if (direct + playoff < 1) {
    return 'Prévoyez au moins une place de qualification.';
  }
  if (direct + playoff >= capacity) {
    return 'Les qualifiés doivent être moins nombreux que les participants.';
  }
  return null;
}

export type CycleSeasonProgress = {
  participants: number;
  capacity: number | null;
  matches: number;
  closedMatches: number;
};

export function isSeasonFull(progress: CycleSeasonProgress) {
  return progress.capacity !== null && progress.participants >= progress.capacity;
}

export function isSeasonFinished(progress: CycleSeasonProgress) {
  return progress.matches > 0 && progress.closedMatches >= progress.matches;
}

export function cycleStage(
  seasons: CycleSeasonProgress[],
  archived: boolean,
): 'empty' | 'registration' | 'ready' | 'running' | 'ready_to_close' | 'archived' {
  if (seasons.length === 0) return 'empty';
  if (archived) return 'archived';
  if (seasons.every(isSeasonFinished)) return 'ready_to_close';
  if (seasons.every((season) => season.matches === 0)) {
    return seasons.every(isSeasonFull) ? 'ready' : 'registration';
  }
  return 'running';
}

export const CYCLE_STAGE_LABELS: Record<ReturnType<typeof cycleStage>, string> = {
  empty: 'Aucune saison',
  registration: 'Inscriptions',
  ready: 'Effectif complet',
  running: 'En cours',
  ready_to_close: 'Clôture automatique',
  archived: 'Terminée',
};

/** Seules les saisons de cycle savent générer leur calendrier seules. */
export function cycleFixtureKind(settings: Record<string, unknown> | null | undefined) {
  const value = settings?.cycle_kind;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Type de calendrier d'une saison. `cycle_kind` fait foi : la RPC de création
 * réécrit `legacy_kind` avec le type du format (`custom`), il n'est donc qu'un
 * repli pour les saisons antérieures.
 */
export function settingsFixtureKind(settings: Record<string, unknown> | null | undefined) {
  for (const key of ['cycle_kind', 'legacy_kind', 'kind'] as const) {
    const value = settings?.[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return '';
}

export function isRosterComplete(participants: number, capacity: number | null | undefined) {
  return typeof capacity === 'number' && capacity > 0 && participants >= Math.max(capacity, 2);
}

export type CyclePlanKind = 'league_double' | 'league_single';

export function cyclePlan(kind: CyclePlanKind) {
  return {
    version: 2,
    kind,
    legacy_kind: kind,
    cycle_kind: kind,
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
    forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
    phases: [
      {
        code: 'league',
        name: 'Championnat',
        type: 'league',
        double_round: kind === 'league_double',
      },
    ],
  };
}

export type ChampionsLeaguePlan = {
  version: 2;
  kind: 'custom';
  legacy_kind: 'groups_knockout';
  cycle_kind: 'groups_knockout';
  points_win: number;
  points_draw: number;
  points_loss: number;
  forfeit_score: number;
  tiebreakers: string[];
  groups: number;
  qualifiers_per_group: number;
  best_thirds: number;
  double_round: boolean;
  phases: FormatPlanPhase[];
};

/** Plan de la Ligue des Champions : groupes puis tableau à 16. */
export function championsLeaguePlan(): ChampionsLeaguePlan {
  return {
    version: 2,
    kind: 'custom',
    legacy_kind: 'groups_knockout',
    cycle_kind: 'groups_knockout',
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
    forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
    // Repris au niveau racine pour les formats hérités (`csf_create_format`).
    groups: CHAMPIONS_LEAGUE.groups,
    qualifiers_per_group: CHAMPIONS_LEAGUE.qualifiersPerGroup,
    best_thirds: CHAMPIONS_LEAGUE.bestThirds,
    double_round: true,
    phases: [
      {
        code: 'groupes',
        name: 'Phase de groupes',
        type: 'group',
        groups: CHAMPIONS_LEAGUE.groups,
        qualifiers_per_group: CHAMPIONS_LEAGUE.qualifiersPerGroup,
        best_thirds: CHAMPIONS_LEAGUE.bestThirds,
        double_round: true,
        auto_advance: true,
        points_win: 3,
        points_draw: 1,
        points_loss: 0,
        forfeit_score: 3,
        tiebreakers: [...DEFAULT_TIEBREAKERS],
      },
      {
        code: 'phase_finale',
        name: 'Huitièmes de finale',
        type: 'knockout',
        source: 'groupes',
        allow_byes: false,
        penalties: true,
        third_place: false,
        two_legged: true,
        seeding: 'cross_group',
      },
    ],
  };
}

type ChampionshipLike = {
  name?: string | null;
  slug?: string | null;
  kind?: string | null;
};

export function isBarrage(championship: ChampionshipLike) {
  return `${championship.name ?? ''} ${championship.slug ?? ''}`.toLowerCase().includes('barrage');
}

export function isChampionsLeague(championship: ChampionshipLike) {
  if (isBarrage(championship)) return false;
  const label = `${championship.name ?? ''} ${championship.slug ?? ''}`;
  return /\bchampions?\b/i.test(label);
}

export function isMainChampionship(championship: ChampionshipLike) {
  return !isChampionsLeague(championship)
    && !isBarrage(championship)
    && (championship.kind ?? 'league') === 'league';
}

export function findCycleChampionships<T extends ChampionshipLike>(championships: T[]) {
  const main = championships.filter(isMainChampionship);
  const championsLeague = championships.find(isChampionsLeague) ?? null;
  const barrage = championships.find(isBarrage) ?? null;
  return { main, championsLeague, barrage };
}
