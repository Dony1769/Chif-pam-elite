export const FORMAT_KINDS = [
  'league_single',
  'league_double',
  'knockout_single',
  'groups',
  'groups_knockout',
] as const;

export type FormatKind = (typeof FORMAT_KINDS)[number];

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
    tiebreakers: ['points', 'h2h', 'goal_diff', 'goals_for', 'wins'],
  },
  league_double: {
    points_win: 3, points_draw: 1, points_loss: 0, forfeit_score: 3,
    tiebreakers: ['points', 'h2h', 'goal_diff', 'goals_for', 'wins'],
  },
  knockout_single: { allow_byes: true },
  groups: {
    groups: 2, qualifiers_per_group: 2, points_win: 3, points_draw: 1,
    points_loss: 0, forfeit_score: 3,
    tiebreakers: ['points', 'goal_diff', 'goals_for', 'wins'],
  },
  groups_knockout: {
    groups: 2, qualifiers_per_group: 2, points_win: 3, points_draw: 1,
    points_loss: 0, forfeit_score: 3,
    tiebreakers: ['points', 'goal_diff', 'goals_for', 'wins'],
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
  tiebreakers: ['points', 'h2h', 'goal_diff', 'goals_for', 'wins'],
  phases: [
    {
      code: 'league',
      name: 'Championnat',
      type: 'league',
      double_round: false,
      auto_advance: false,
      tiebreakers: ['points', 'h2h', 'goal_diff', 'goals_for', 'wins'],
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
      : ['points', 'h2h', 'goal_diff', 'goals_for', 'wins'],
  };
  switch (kind) {
    case 'league_double':
      return { ...base, phases: [{ code: 'league', name: 'Championnat', type: 'league', double_round: true }] };
    case 'knockout_single':
      return { ...base, phases: [{ code: 'knockout', name: 'Élimination directe', type: 'knockout', allow_byes: settings.allow_byes !== false, penalties: true }] };
    case 'groups':
      return { ...base, phases: [{ code: 'groupes', name: 'Phase de groupes', type: 'group', groups: Number(settings.groups ?? 2), qualifiers_per_group: Number(settings.qualifiers_per_group ?? 2), double_round: false }] };
    case 'groups_knockout':
      return {
        ...base,
        phases: [
          { code: 'groupes', name: 'Phase de groupes', type: 'group', groups: Number(settings.groups ?? 2), qualifiers_per_group: Number(settings.qualifiers_per_group ?? 2), double_round: false, auto_advance: true },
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
    if (!Number.isInteger(groups) || groups < 2) return 'Au moins deux groupes sont requis.';
    if (!Number.isInteger(qualifiers) || qualifiers < 1) return 'Qualifiés par groupe invalides.';
    if (qualifiers >= 4) return 'Deux qualifiés par groupe au maximum.';
  }

  if (kind === 'knockout_single' && typeof settings.allow_byes !== 'boolean') {
    return 'Paramètre d’exemptions manquant.';
  }

  return null;
}
