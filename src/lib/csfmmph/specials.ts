import { DEFAULT_TIEBREAKERS, type FormatPlan, type FormatPlanPhase } from './formats';

/**
 * Compétitions hors cycle : aucune restriction de saison, ouverture à la demande
 * par un ADM principal. Les sélections nationales n'existent que pour le monde.
 */
export type SpecialCategory = 'special' | 'world';
export type SpecialPool = 'nations' | 'clubs' | 'champions';

export type SpecialDefinition = {
  slug: string;
  name: string;
  shortName: string;
  category: SpecialCategory;
  pool: SpecialPool;
  capacity: number;
  summary: string;
  /** L'édition est créée par le système (Supercoupe). */
  automatic: boolean;
  /** Le format se règle à chaque ouverture (Nouvel An, Week-end Challenge). */
  customizable: boolean;
  defaultPlan: () => SpecialPlan;
};

type GroupOptions = {
  groups: number;
  qualifiersPerGroup: number;
  bestThirds: number;
  doubleRound: boolean;
  thirdPlace?: boolean;
  knockout?: boolean;
  knockoutName?: string;
};

export type SpecialPlan = FormatPlan & {
  legacy_kind: 'groups' | 'groups_knockout';
  cycle_kind: 'groups' | 'groups_knockout';
};

function plan(phases: FormatPlanPhase[], kind: 'groups' | 'groups_knockout'): SpecialPlan {
  return {
    version: 2,
    kind: 'custom',
    phases,
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
    forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
    legacy_kind: kind,
    cycle_kind: kind,
  };
}

function groupPhase(options: GroupOptions): FormatPlanPhase {
  return {
    code: 'groupes',
    name: 'Phase de groupes',
    type: 'group',
    groups: options.groups,
    qualifiers_per_group: options.qualifiersPerGroup,
    best_thirds: options.bestThirds,
    double_round: options.doubleRound,
    auto_advance: options.knockout !== false,
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
    forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
  };
}

function knockoutPhase(name: string, thirdPlace = false): FormatPlanPhase {
  return {
    code: 'phase_finale',
    name,
    type: 'knockout',
    source: 'groupes',
    allow_byes: false,
    penalties: true,
    third_place: thirdPlace,
    seeding: 'cross_group',
    two_legged: false,
  };
}

export function groupOptionsFrom(plan: FormatPlan | null | undefined) {
  const phase = plan?.phases?.find((item) => item.type === 'group');
  return {
    groups: Number(phase?.groups ?? 2),
    qualifiersPerGroup: Number(phase?.qualifiers_per_group ?? 2),
    bestThirds: Number(phase?.best_thirds ?? 0),
    doubleRound: Boolean(phase?.double_round),
  };
}

/** Nombre de qualifiés pour la phase finale (ou 0 sans tableau). */
export function qualifiedSize(plan: FormatPlan | null | undefined): number {
  const knockout = plan?.phases?.find((item) => item.type === 'knockout');
  if (!knockout) return 0;
  const { groups, qualifiersPerGroup, bestThirds } = groupOptionsFrom(plan);
  return groups * qualifiersPerGroup + bestThirds;
}

export function knockoutRoundName(size: number): string {
  const labels: Record<number, string> = {
    2: 'Finale',
    4: 'Demi-finales',
    8: 'Quarts de finale',
    16: 'Huitièmes de finale',
    32: 'Seizièmes de finale',
  };
  return labels[size] ?? 'Phase finale';
}

export function formatSummary(plan: FormatPlan | null | undefined): string {
  const { groups, qualifiersPerGroup, bestThirds, doubleRound } = groupOptionsFrom(plan);
  if (!groups) return 'Format à définir';
  const size = qualifiedSize(plan);
  const groupLabel = `${groups} groupe${groups > 1 ? 's' : ''}`;
  const qualified = `${qualifiersPerGroup} qualifié${qualifiersPerGroup > 1 ? 's' : ''}/groupe${bestThirds > 0 ? ` + ${bestThirds} meilleur${bestThirds > 1 ? 's' : ''} troisième${bestThirds > 1 ? 's' : ''}` : ''}`;
  const legs = doubleRound ? 'aller-retour' : 'match unique';
  if (!size) return `${groupLabel} · ${legs}`;
  return `${groupLabel} · ${qualified} · ${knockoutRoundName(size)}`;
}

export function customCupPlan(options: GroupOptions): SpecialPlan {
  const qualified = options.groups * options.qualifiersPerGroup + options.bestThirds;
  const withKnockout = options.knockout !== false;
  const phases: FormatPlanPhase[] = [groupPhase(options)];
  if (withKnockout) {
    phases.push(knockoutPhase(options.knockoutName || knockoutRoundName(qualified), options.thirdPlace));
  }
  return plan(phases, withKnockout ? 'groups_knockout' : 'groups');
}

export type CustomCupInput = {
  teams: number;
  groups: number;
  qualifiersPerGroup: number;
  bestThirds: number;
  doubleRound: boolean;
  thirdPlace: boolean;
  knockout: boolean;
};

export function validateCustomCup(input: CustomCupInput): string | null {
  const { teams, groups, qualifiersPerGroup, bestThirds, knockout } = input;
  if (!Number.isInteger(teams) || teams < 4 || teams > 64) return 'Entre 4 et 64 équipes.';
  if (!Number.isInteger(groups) || groups < 2 || groups > 16) return 'Entre 2 et 16 groupes.';
  if (teams % groups !== 0) return 'Le nombre d’équipes doit être divisible par le nombre de groupes.';
  const groupSize = teams / groups;
  if (groupSize < 2 || groupSize > 8) return 'Chaque groupe doit compter entre 2 et 8 équipes.';
  if (!Number.isInteger(qualifiersPerGroup) || qualifiersPerGroup < 1) return 'Au moins un qualifié par groupe.';
  if (qualifiersPerGroup >= groupSize) return 'Les qualifiés doivent être moins nombreux que le groupe.';
  if (!Number.isInteger(bestThirds) || bestThirds < 0 || bestThirds > groups) {
    return 'Repêchage : entre 0 et un troisième par groupe.';
  }
  if (!knockout) return null;
  const qualified = groups * qualifiersPerGroup + bestThirds;
  if (qualified < 4) return 'La phase finale demande au moins 4 qualifiés.';
  if ((qualified & (qualified - 1)) !== 0) {
    return 'Groupes + repêchage doivent former une puissance de 2 (4, 8, 16…).';
  }
  return null;
}

/** Nombre de matchs de groupe attendus (aller simple ou aller-retour). */
export function groupMatchCount(teams: number, groups: number, doubleRound: boolean) {
  const groupSize = teams / groups;
  const perGroup = (groupSize * (groupSize - 1)) / 2;
  return perGroup * groups * (doubleRound ? 2 : 1);
}

export function worldCupPlan(): SpecialPlan {
  return customCupPlan({
    groups: 8,
    qualifiersPerGroup: 2,
    bestThirds: 0,
    doubleRound: false,
    knockout: true,
  });
}

export function nationsLeaguePlan(): SpecialPlan {
  return customCupPlan({
    groups: 6,
    qualifiersPerGroup: 2,
    bestThirds: 4,
    doubleRound: true,
    knockout: true,
  });
}

export function supercupPlan(): SpecialPlan {
  return customCupPlan({
    groups: 2,
    qualifiersPerGroup: 2,
    bestThirds: 0,
    doubleRound: false,
    knockout: true,
  });
}

export function weekendChallengePlan(): SpecialPlan {
  return customCupPlan({
    groups: 2,
    qualifiersPerGroup: 2,
    bestThirds: 0,
    doubleRound: false,
    knockout: true,
  });
}

export function newYearCupPlan(): SpecialPlan {
  return customCupPlan({
    groups: 4,
    qualifiersPerGroup: 2,
    bestThirds: 0,
    doubleRound: false,
    knockout: true,
  });
}

export const SPECIAL_DEFINITIONS: SpecialDefinition[] = [
  {
    slug: 'coupe-du-monde-csfmmph',
    name: 'Coupe du Monde CSFMMPH',
    shortName: 'Coupe du Monde',
    category: 'world',
    pool: 'nations',
    capacity: 32,
    summary: '32 sélections · 8 groupes de 4 · 16 qualifiés · match unique',
    automatic: false,
    customizable: false,
    defaultPlan: worldCupPlan,
  },
  {
    slug: 'ligue-des-nations-csfmmph',
    name: 'Ligue des Nations CSFMMPH',
    shortName: 'Ligue des Nations',
    category: 'world',
    pool: 'nations',
    capacity: 24,
    summary: '24 sélections · 6 groupes de 4 en aller-retour · 16 qualifiés',
    automatic: false,
    customizable: false,
    defaultPlan: nationsLeaguePlan,
  },
  {
    slug: 'coupe-nouvelle-saison',
    name: 'Coupe Nouvelle Saison',
    shortName: 'Nouvelle Saison',
    category: 'special',
    pool: 'clubs',
    capacity: 24,
    summary: '24 clubs · 6 groupes de 4 en aller-retour · 16 qualifiés',
    automatic: false,
    customizable: false,
    defaultPlan: nationsLeaguePlan,
  },
  {
    slug: 'coupe-nouvel-an',
    name: 'Coupe du Nouvel An',
    shortName: 'Nouvel An',
    category: 'special',
    pool: 'clubs',
    capacity: 16,
    summary: 'Format libre : équipes, groupes et phases au choix de l’ADM',
    automatic: false,
    customizable: true,
    defaultPlan: newYearCupPlan,
  },
  {
    slug: 'week-end-challenge',
    name: 'Week-end Challenge',
    shortName: 'Week-end',
    category: 'special',
    pool: 'clubs',
    capacity: 8,
    summary: 'Format variable : nouveau tirage à chaque édition',
    automatic: false,
    customizable: true,
    defaultPlan: weekendChallengePlan,
  },
  {
    slug: 'supercoupe-csfmmph',
    name: 'Supercoupe CSFMMPH',
    shortName: 'Supercoupe',
    category: 'special',
    pool: 'champions',
    capacity: 6,
    summary: '6 champions · 2 groupes de 3 · demi-finales',
    automatic: true,
    customizable: false,
    defaultPlan: supercupPlan,
  },
];

export function specialDefinition(slug: string | null | undefined): SpecialDefinition | null {
  return SPECIAL_DEFINITIONS.find((item) => item.slug === slug) ?? null;
}

export function isSpecialCategory(category: string | null | undefined): boolean {
  return category === 'special' || category === 'world';
}
