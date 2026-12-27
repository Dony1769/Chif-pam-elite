/**
 * Distinctions de saison, en fonctions pures : le composant affiche, il ne
 * décide rien. Les mêmes libellés viennent de `csf_trophies`.
 */

export type HonourItem = {
  code: string;
  name: string;
  category: string;
  value: number | null;
  details: Record<string, unknown>;
  championship: string | null;
};

export type HonoursSummary = {
  memberId: string;
  editionNo: string | null;
  goldenBoots: number;
  bestDefences: number;
  leagueTopScorers: number;
  leagueBestDefences: number;
  titles: number;
  cups: number;
  runnerUps: number;
  thirdPlaces: number;
  mvp: number;
  revelation: number;
  ballonDor: number;
  /** Titres et distinctions gagnés sur la plateforme (pas les titres historiques). */
  careerTitles: number;
  careerHonours: number;
  /** Titres et distinctions antérieurs au site, conservés séparément. */
  legacyTitles: number;
  legacyHonours: number;
  items: HonourItem[];
};

export function emptyHonours(memberId = ''): HonoursSummary {
  return {
    memberId,
    editionNo: null,
    goldenBoots: 0,
    bestDefences: 0,
    leagueTopScorers: 0,
    leagueBestDefences: 0,
    titles: 0,
    cups: 0,
    runnerUps: 0,
    thirdPlaces: 0,
    mvp: 0,
    revelation: 0,
    ballonDor: 0,
    careerTitles: 0,
    careerHonours: 0,
    legacyTitles: 0,
    legacyHonours: 0,
    items: [],
  };
}

/**
 * Bonus de palmarès pour entrer dans la liste du Ballon d'Or. Les titres
 * collectifs pèsent moins qu'une distinction individuelle : un Soulier d'Or
 * vaut plus qu'un championnat, mais ne peut pas, seul, propulser un joueur
 * sans notes. Plafonné pour que les notes restent le premier critère.
 */
export const HONOURS_BONUS_WEIGHTS = {
  goldenBoot: 0.35,
  bestDefence: 0.25,
  leagueTopScorer: 0.12,
  leagueBestDefence: 0.1,
  title: 0.15,
  cup: 0.1,
  mvp: 0.08,
  revelation: 0.08,
} as const;

export const HONOURS_BONUS_CAP = 1.5;

/**
 * Barème du palmarès dans la valeur d'un joueur (0..100). Une distinction
 * individuelle pèse plus qu'un titre collectif ; le total est plafonné pour
 * ne jamais dépasser la note et la performance.
 */
export const HONOURS_SCORE_WEIGHTS = {
  goldenBoot: 30,
  bestDefence: 20,
  leagueTopScorer: 12,
  leagueBestDefence: 10,
  title: 10,
  cup: 8,
  mvp: 5,
  revelation: 5,
} as const;

export function honoursScore(summary: HonoursSummary | null | undefined): number {
  if (!summary) return 0;
  const total =
    summary.goldenBoots * HONOURS_SCORE_WEIGHTS.goldenBoot
    + summary.bestDefences * HONOURS_SCORE_WEIGHTS.bestDefence
    + summary.leagueTopScorers * HONOURS_SCORE_WEIGHTS.leagueTopScorer
    + summary.leagueBestDefences * HONOURS_SCORE_WEIGHTS.leagueBestDefence
    + summary.titles * HONOURS_SCORE_WEIGHTS.title
    + summary.cups * HONOURS_SCORE_WEIGHTS.cup
    + summary.mvp * HONOURS_SCORE_WEIGHTS.mvp
    + summary.revelation * HONOURS_SCORE_WEIGHTS.revelation;
  return Math.min(100, Math.round(total * 10) / 10);
}

export function honoursBonus(summary: HonoursSummary | null | undefined): number {
  if (!summary) return 0;
  const total =
    summary.goldenBoots * HONOURS_BONUS_WEIGHTS.goldenBoot
    + summary.bestDefences * HONOURS_BONUS_WEIGHTS.bestDefence
    + summary.leagueTopScorers * HONOURS_BONUS_WEIGHTS.leagueTopScorer
    + summary.leagueBestDefences * HONOURS_BONUS_WEIGHTS.leagueBestDefence
    + summary.titles * HONOURS_BONUS_WEIGHTS.title
    + summary.cups * HONOURS_BONUS_WEIGHTS.cup
    + summary.mvp * HONOURS_BONUS_WEIGHTS.mvp
    + summary.revelation * HONOURS_BONUS_WEIGHTS.revelation;
  return Math.min(HONOURS_BONUS_CAP, Math.round(total * 100) / 100);
}

export type HonourTone = 'gold' | 'silver' | 'green' | 'blue' | 'violet';

export type HonourChip = {
  code: string;
  label: string;
  count: number;
  tone: HonourTone;
};

/** Pièces affichées dans le volet d'un nommé, la plus rare d'abord. */
export function honourChips(summary: HonoursSummary | null | undefined): HonourChip[] {
  if (!summary) return [];
  const chips: HonourChip[] = [
    { code: 'golden_boot', label: 'Soulier d’Or', count: summary.goldenBoots, tone: 'gold' },
    { code: 'best_defence_global', label: 'Meilleure défense CSFMMPH', count: summary.bestDefences, tone: 'green' },
    { code: 'top_scorer', label: 'Meilleur buteur de ligue', count: summary.leagueTopScorers, tone: 'gold' },
    { code: 'best_defense', label: 'Meilleure défense de ligue', count: summary.leagueBestDefences, tone: 'green' },
    { code: 'ballon_dor', label: 'Ballon d’Or', count: summary.ballonDor, tone: 'gold' },
    { code: 'champion', label: 'Titres', count: summary.titles, tone: 'gold' },
    { code: 'cup', label: 'Coupes', count: summary.cups, tone: 'silver' },
    { code: 'mvp', label: 'MVP', count: summary.mvp, tone: 'violet' },
    { code: 'revelation', label: 'Révélation', count: summary.revelation, tone: 'blue' },
    { code: 'runner_up', label: 'Finales perdues', count: summary.runnerUps, tone: 'silver' },
    { code: 'third_place', label: 'Troisièmes places', count: summary.thirdPlaces, tone: 'silver' },
  ];
  return chips.filter((chip) => chip.count > 0);
}

/** Une ligne lisible pour un titre de cérémonie ou un résumé de profil. */
export function honoursHeadline(summary: HonoursSummary | null | undefined): string {
  const chips = honourChips(summary);
  if (chips.length === 0) return 'Aucune distinction';
  return chips
    .slice(0, 3)
    .map((chip) => `${chip.count} ${chip.label}`)
    .join(' · ');
}

export type TrophyGlyphName =
  | 'boot'
  | 'shield'
  | 'crown'
  | 'ball'
  | 'star'
  | 'cup'
  | 'medal'
  | 'globe'
  | 'trophy';

const GLYPH_BY_CODE: Record<string, TrophyGlyphName> = {
  golden_boot: 'boot',
  top_scorer: 'boot',
  best_attack: 'boot',
  best_defence_global: 'shield',
  best_defense: 'shield',
  champion: 'crown',
  ballon_dor: 'ball',
  mvp: 'ball',
  revelation: 'star',
  cup: 'cup',
  special: 'cup',
  runner_up: 'medal',
  third_place: 'medal',
};

/**
 * Icône d'une distinction. Le code fait foi ; le nom sert de repli pour les
 * titres historiques saisis à la main, qui n'ont pas toujours de code connu.
 */
export function glyphForHonour(input: {
  code?: string | null;
  name?: string | null;
  category?: string | null;
}): TrophyGlyphName {
  const code = (input.code ?? '').trim().toLowerCase();
  if (GLYPH_BY_CODE[code]) return GLYPH_BY_CODE[code];
  const category = (input.category ?? '').trim().toLowerCase();
  if (GLYPH_BY_CODE[category]) return GLYPH_BY_CODE[category];

  const name = (input.name ?? '').toLowerCase();
  if (name.includes('soulier') || name.includes('buteur') || name.includes('attaque')) return 'boot';
  if (name.includes('défense') || name.includes('defense')) return 'shield';
  if (name.includes('champion')) return 'crown';
  if (name.includes('ballon')) return 'ball';
  if (name.includes('révélation') || name.includes('revelation')) return 'star';
  if (name.includes('monde') || name.includes('nation')) return 'globe';
  if (name.includes('coupe') || name.includes('supercoupe')) return 'cup';
  if (name.includes('vice') || name.includes('deuxième') || name.includes('troisième')) return 'medal';
  return 'trophy';
}

/** Détail chiffré d'une distinction d'édition, quand il existe. */
export function honourValueLabel(item: HonourItem): string | null {
  if (item.code === 'golden_boot' && item.value !== null) {
    const matches = Number(item.details.matches ?? 0);
    const competitions = Number(item.details.competitions ?? 0);
    const parts = [`${item.value} buts`];
    if (matches > 0) parts.push(`${matches} matchs`);
    if (competitions > 1) parts.push(`${competitions} compétitions`);
    return parts.join(' · ');
  }
  if (item.code === 'best_defence_global') {
    const against = Number(item.details.goalsAgainst ?? item.value ?? 0);
    const perMatch = Number(item.details.perMatch ?? 0);
    return `${against} encaissés · ${perMatch.toFixed(2).replace('.', ',')}/match`;
  }
  return null;
}

/** Ordre d'affichage des distinctions dans la cérémonie. */
const CATEGORY_ORDER: Record<string, number> = {
  top_scorer: 0,
  best_defense: 1,
  mvp: 2,
  title: 3,
  cup: 4,
  runner_up: 5,
  third_place: 6,
  revelation: 7,
  special: 8,
};

const CODE_ORDER: Record<string, number> = {
  golden_boot: 0,
  top_scorer: 1,
  best_defence_global: 2,
  best_defense: 3,
};

export function sortHonourItems(items: HonourItem[]): HonourItem[] {
  return [...items].sort((left, right) => {
    const rank = (CATEGORY_ORDER[left.category] ?? 9) - (CATEGORY_ORDER[right.category] ?? 9);
    if (rank !== 0) return rank;
    const code = (CODE_ORDER[left.code] ?? 9) - (CODE_ORDER[right.code] ?? 9);
    if (code !== 0) return code;
    return left.name.localeCompare(right.name, 'fr');
  });
}
