export const FORMAT_KINDS = [
  'league_single',
  'league_double',
  'knockout_single',
  'groups',
  'groups_knockout',
] as const;

export type FormatKind = (typeof FORMAT_KINDS)[number];

/** Ordre officiel CSFMMPH : points, confrontation directe, différence de buts,
 * victoires, buts marqués, buts encaissés. */
export const DEFAULT_TIEBREAKERS = [
  'points', 'h2h', 'h2h_diff', 'goal_diff', 'wins', 'goals_for', 'fewest_conceded',
] as const;

export const FORMAT_LABELS: Record<FormatKind, string> = {
  league_single: 'Championnat aller simple',
  league_double: 'Championnat aller-retour',
  knockout_single: 'Élimination directe',
  groups: 'Phase de groupes',
  groups_knockout: 'Groupes puis éliminations',
};

export const DEFAULT_SETTINGS: Record<FormatKind, Record<string, unknown>> = {
  league_single: {
    points_win: 3, points_draw: 1, points_loss: 0, forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
  },
  league_double: {
    points_win: 3, points_draw: 1, points_loss: 0, forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
  },
  knockout_single: { allow_byes: true },
  groups: {
    groups: 2, qualifiers_per_group: 2, best_thirds: 0, points_win: 3,
    points_draw: 1, points_loss: 0, forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
  },
  groups_knockout: {
    groups: 2, qualifiers_per_group: 2, best_thirds: 0, points_win: 3,
    points_draw: 1, points_loss: 0, forfeit_score: 3,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
  },
};

export function isFormatKind(value: string): value is FormatKind {
  return (FORMAT_KINDS as readonly string[]).includes(value);
}

export type PlanPhaseType = 'league' | 'group' | 'knockout' | 'playoff' | 'placement';

export type FormatPlanPhase = {
  code: string;
  name: string;
  type: PlanPhaseType;
  source?: string | null;
  auto_advance?: boolean;
  double_round?: boolean;
  groups?: number;
  qualifiers_per_group?: number;
  /** Meilleurs troisièmes repêchés en plus des qualifiés par groupe. */
  best_thirds?: number;
  allow_byes?: boolean;
  two_legged?: boolean;
  third_place?: boolean;
  penalties?: boolean;
  seeding?: 'cross_group' | 'random' | 'fixed';
  away_goals?: boolean;
  target_phase?: string | null;
  points_win?: number;
  points_draw?: number;
  points_loss?: number;
  forfeit_score?: number;
  tiebreakers?: string[];
};

export type FormatPlan = {
  version: 2;
  kind?: 'custom';
  phases: FormatPlanPhase[];
  points_win?: number;
  points_draw?: number;
  points_loss?: number;
  forfeit_score?: number;
  tiebreakers?: string[];
};

export const DEFAULT_PLAN: FormatPlan = {
  version: 2,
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
      double_round: false,
      auto_advance: false,
      tiebreakers: [...DEFAULT_TIEBREAKERS],
    },
  ],
};

export function legacyPlan(kind: FormatKind, settings: Record<string, unknown> = {}): FormatPlan {
  const base = {
    version: 2 as const,
    points_win: Number(settings.points_win ?? 3),
    points_draw: Number(settings.points_draw ?? 1),
    points_loss: Number(settings.points_loss ?? 0),
    forfeit_score: Number(settings.forfeit_score ?? 3),
    tiebreakers: Array.isArray(settings.tiebreakers)
      ? settings.tiebreakers.map(String)
      : [...DEFAULT_TIEBREAKERS],
  };
  switch (kind) {
    case 'league_double':
      return { ...base, phases: [{ code: 'league', name: 'Championnat', type: 'league', double_round: true }] };
    case 'knockout_single':
      return { ...base, phases: [{ code: 'knockout', name: 'Élimination directe', type: 'knockout', allow_byes: settings.allow_byes !== false, penalties: true }] };
    case 'groups':
      return { ...base, phases: [{ code: 'groupes', name: 'Phase de groupes', type: 'group', groups: Number(settings.groups ?? 2), qualifiers_per_group: Number(settings.qualifiers_per_group ?? 2), best_thirds: Number(settings.best_thirds ?? 0), double_round: false }] };
    case 'groups_knockout':
      return {
        ...base,
        phases: [
          { code: 'groupes', name: 'Phase de groupes', type: 'group', groups: Number(settings.groups ?? 2), qualifiers_per_group: Number(settings.qualifiers_per_group ?? 2), best_thirds: Number(settings.best_thirds ?? 0), double_round: false, auto_advance: true },
          { code: 'phase_finale', name: 'Phase finale', type: 'knockout', source: 'groupes', allow_byes: false, penalties: true, third_place: false, seeding: 'cross_group' },
        ],
      };
    case 'league_single':
    default:
      return { ...base, phases: [{ code: 'league', name: 'Championnat', type: 'league', double_round: false }] };
  }
}

export function normalizePlan(value: unknown, fallbackKind: string = 'league_single', settings: Record<string, unknown> = {}): FormatPlan {
  if (value && typeof value === 'object' && Array.isArray((value as FormatPlan).phases)) {
    return value as FormatPlan;
  }
  return legacyPlan(isFormatKind(fallbackKind) ? fallbackKind : 'league_single', settings);
}

export function validateFormatPlan(plan: FormatPlan): string | null {
  if (!plan || !Array.isArray(plan.phases) || plan.phases.length < 1) return 'Au moins une phase est requise.';
  if (plan.phases.length > 12) return 'Douze phases maximum.';
  const codes = new Set<string>();
  for (const [index, phase] of plan.phases.entries()) {
    if (!phase.code || !/^[a-z0-9_-]+$/i.test(phase.code)) return `Code de phase invalide (${index + 1}).`;
    if (codes.has(phase.code)) return `Code de phase dupliqué : ${phase.code}.`;
    codes.add(phase.code);
    if (!['league', 'group', 'knockout', 'playoff', 'placement'].includes(phase.type)) {
      return `Type de phase invalide : ${phase.type}.`;
    }
    if (phase.type === 'group') {
      if (!Number.isInteger(Number(phase.groups)) || Number(phase.groups) < 1) return 'Au moins un groupe est requis.';
      if (!Number.isInteger(Number(phase.qualifiers_per_group)) || Number(phase.qualifiers_per_group) < 1) {
        return 'Qualifiés par groupe invalides.';
      }
      if (Number(phase.qualifiers_per_group) > Number(phase.groups) * 8) return 'Trop de qualifiés par groupe.';
      const bestThirds = Number(phase.best_thirds ?? 0);
      if (!Number.isInteger(bestThirds) || bestThirds < 0 || bestThirds > 8) {
        return 'Repêchage des meilleurs troisièmes : entre 0 et 8.';
      }
      const total = Number(phase.groups) * Number(phase.qualifiers_per_group) + bestThirds;
      if (bestThirds > 0 && total > 0 && (total & (total - 1)) !== 0) {
        return 'Groupes + repêchage doivent former une puissance de 2 (8, 16, 32…).';
      }
    }
    if (phase.type === 'placement' && index === 0) return 'Une phase de classement ne peut pas être la première.';
    if (phase.source && !plan.phases.some((p) => p.code === phase.source && p.code !== phase.code)) {
      return `Phase source introuvable pour ${phase.code}.`;
    }
  }
  return null;
}

export function planHasType(plan: FormatPlan, type: PlanPhaseType): boolean {
  return plan.phases.some((phase) => phase.type === type);
}

/** Phase finale en aller-retour ? La finale, elle, reste toujours un match sec. */
export function knockoutTwoLegged(plan: FormatPlan | null | undefined): boolean {
  return Boolean(plan?.phases?.find((phase) => phase.type === 'knockout')?.two_legged);
}

export function validateFormatSettings(
  kind: string,
  settings: Record<string, unknown>,
): string | null {
  if (!isFormatKind(kind)) return 'Format non pris en charge.';

  if (kind !== 'knockout_single') {
    for (const key of ['points_win', 'points_draw', 'points_loss']) {
      const value = Number(settings[key]);
      if (!Number.isInteger(value) || value < 0) {
        return 'Le barème de points doit être composé d’entiers positifs.';
      }
    }
  }

  if (kind === 'groups' || kind === 'groups_knockout') {
    const groups = Number(settings.groups);
    const qualifiers = Number(settings.qualifiers_per_group);
    const bestThirds = Number(settings.best_thirds ?? 0);
    if (!Number.isInteger(groups) || groups < 2) return 'Au moins deux groupes sont requis.';
    if (!Number.isInteger(qualifiers) || qualifiers < 1) return 'Qualifiés par groupe invalides.';
    if (qualifiers >= 4) return 'Trois qualifiés par groupe au maximum.';
    if (!Number.isInteger(bestThirds) || bestThirds < 0 || bestThirds > 8) {
      return 'Repêchage des meilleurs troisièmes : entre 0 et 8.';
    }
  }

  if (kind === 'knockout_single' && typeof settings.allow_byes !== 'boolean') {
    return 'Paramètre d’exemptions manquant.';
  }

  return null;
}

/** Configuration de la phase de groupes d'un plan (valeurs par défaut incluses). */
export function groupPhaseConfig(plan: FormatPlan | null | undefined) {
  const phase = plan?.phases?.find((item) => item.type === 'group');
  return {
    groups: Number(phase?.groups ?? 2),
    qualifiersPerGroup: Number(phase?.qualifiers_per_group ?? 2),
    bestThirds: Number(phase?.best_thirds ?? 0),
    doubleRound: Boolean(phase?.double_round),
    knockout: plan?.phases?.find((item) => item.type === 'knockout') ?? null,
  };
}
