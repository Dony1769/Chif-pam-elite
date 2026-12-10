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
