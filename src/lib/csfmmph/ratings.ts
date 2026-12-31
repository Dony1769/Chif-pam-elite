/**
 * Notes des players.
 *
 * Un player dirige un club : ses statistiques sont celles de son équipe. La note
 * d'un match combine donc le résultat et cinq relevés facultatifs (tirs, tirs
 * cadrés, possession, précision des passes, fautes, hors-jeu).
 *
 * Les relevés absents prennent une valeur neutre (la médiane du championnat) :
 * un club dont l'ADM ne saisit pas le bloc « Avancé » n'est ni récompensé ni
 * puni. C'est ce qui rend la note comparable d'un match à l'autre.
 */

export type MatchStatsSide = {
  shots: number | null;
  shotsOnTarget: number | null;
  possession: number | null;
  passAccuracy: number | null;
  fouls: number | null;
  offsides: number | null;
};

export type MatchStats = { home: MatchStatsSide; away: MatchStatsSide };

/** Valeurs neutres : médiane observée d'un match de CSFMMPH. */
export const RATING_NEUTRAL = {
  shots: 10,
  shotsOnTarget: 4,
  possession: 50,
  passAccuracy: 75,
  fouls: 3,
  offsides: 2,
} as const;

export const EMPTY_STATS_SIDE: MatchStatsSide = {
  shots: null,
  shotsOnTarget: null,
  possession: null,
  passAccuracy: null,
  fouls: null,
  offsides: null,
};

/**
 * Note cible et force de réduction. Un joueur qui n'a joué qu'un match à 9,0
 * ne doit pas devancer une saison complète à 7,5 : la moyenne est tirée vers
 * 6,0 d'autant plus fort que l'échantillon est petit. `K = 2,5` correspond à
 * deux matchs et demi de crédit neutre.
 */
export const RATING_TARGET = 6.0;
export const RATING_SHRINKAGE_K = 2.5;

/** Confiance : un joueur devient « fiable » à partir de dix matchs notés. */
export const RATING_CONFIDENCE_MATCHES = 10;

/**
 * Performance de saison : le résultat porte le plus, puis l'attaque, puis la
 * défense. Le volume (matchs joués) pèse un quart pour qu'une saison complète
 * ne soit pas battue par trois cartons isolés.
 */
export const PERFORMANCE_WEIGHTS = { result: 0.45, attack: 0.30, defence: 0.25 } as const;
export const PERFORMANCE_VOLUME_WEIGHT = 0.25;
export const PERFORMANCE_FULL_MATCHES = 15;

export type MatchRating = {
  total: number;
  result: number;
  attack: number;
  control: number;
  defence: number;
  discipline: number;
  /** Vrai dès qu'un relevé du match (un camp ou l'autre) existe. */
  hasStats: boolean;
};

export type MatchRatingInput = {
  goalsFor: number;
  goalsAgainst: number;
  stats?: MatchStatsSide | null;
  opponent?: MatchStatsSide | null;
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function hasAnyStat(side: MatchStatsSide | null | undefined): boolean {
  if (!side) return false;
  return Object.values(side).some((value) => typeof value === 'number' && Number.isFinite(value));
}

export function matchRating({ goalsFor, goalsAgainst, stats, opponent }: MatchRatingInput): MatchRating {
  const goalDiff = goalsFor - goalsAgainst;
  const outcome = goalDiff > 0 ? 6.2 : goalDiff === 0 ? 5.9 : 5.6;
  const result = outcome + Math.sign(goalDiff) * Math.min(Math.abs(goalDiff), 3) * 0.2;

  const shots = stats?.shots ?? RATING_NEUTRAL.shots;
  const shotsOnTarget = stats?.shotsOnTarget ?? RATING_NEUTRAL.shotsOnTarget;
  const possession = stats?.possession ?? RATING_NEUTRAL.possession;
  const passAccuracy = stats?.passAccuracy ?? RATING_NEUTRAL.passAccuracy;
  const fouls = stats?.fouls ?? RATING_NEUTRAL.fouls;
  const offsides = stats?.offsides ?? RATING_NEUTRAL.offsides;
  const concededShotsOnTarget = opponent?.shotsOnTarget ?? RATING_NEUTRAL.shotsOnTarget;

  const attack = Math.min(goalsFor, 4) * 0.3
    + (shotsOnTarget - RATING_NEUTRAL.shotsOnTarget) * 0.09
    + (shots - RATING_NEUTRAL.shots) * 0.03;

  const control = (possession - RATING_NEUTRAL.possession) * 0.007
    + (passAccuracy - RATING_NEUTRAL.passAccuracy) * 0.018;

  const defence = -Math.min(goalsAgainst, 5) * 0.22
    + (goalsAgainst === 0 ? 0.3 : 0)
    - (concededShotsOnTarget - RATING_NEUTRAL.shotsOnTarget) * 0.05;

  const discipline = -Math.min(fouls, 10) * 0.04 - Math.min(offsides, 6) * 0.02;

  const total = clamp(round1(result + attack + control + defence + discipline), 3, 10);

  return {
    total,
    result: round1(result),
    attack: round1(attack),
    control: round1(control),
    defence: round1(defence),
    discipline: round1(discipline),
    hasStats: hasAnyStat(stats) || hasAnyStat(opponent),
  };
}

/** Match d'un player, déjà résolu côté données. */
export type RatedMatch = {
  participationId: string;
  goalsFor: number;
  goalsAgainst: number;
  rating: number;
  hasStats: boolean;
  stats?: MatchStatsSide | null;
  /** Poids du championnat : 1 par défaut, 0,25 pour une sélection. */
  weight?: number;
  /** Match d'un championnat principal (ligue ou Ligue des Champions). */
  main?: boolean;
  /** Poids dans la performance Ballon d'Or : 1 ligue/LdC, 0,45 Week-end Challenge, 0,50 Coupe du Nouvel An, 0 sinon. */
  performanceWeight?: number;
};

export type PlayerRatingSummary = {
  participationId: string;
  matches: number;
  ratedMatches: number;
  statsMatches: number;
  /** Moyenne réduite (tirée vers 6,0), 0 quand aucun match noté. */
  average: number;
  /** Moyenne brute, pour l'affichage de contrôle. */
  rawAverage: number;
  /** Confiance 0..1 : part du seuil de dix matchs notés. */
  confidence: number;
  /** Part des matchs notés disposant de statistiques (0..1). */
  coverage: number;
  goalsPerMatch: number;
  concededPerMatch: number;
  cleanSheetRate: number;
  shotsOnTargetPerMatch: number;
  possession: number;
  passAccuracy: number;
  /** Bilan, pour la performance et les cartes. */
  wins: number;
  draws: number;
  losses: number;
  /** Profils normalisés 0..1 pour l'attribution des postes. */
  attack: number;
  control: number;
  defence: number;
};

function mean(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** Somme pondérée et poids total, pour la moyenne et la réduction. */
function weightedStats(matches: RatedMatch[]): { total: number; weights: number } {
  let total = 0;
  let weights = 0;
  for (const match of matches) {
    const weight = match.weight ?? 1;
    if (weight <= 0) continue;
    total += match.rating * weight;
    weights += weight;
  }
  return { total, weights };
}

/** Moyenne où chaque match pèse selon son championnat. */
function weightedMean(matches: RatedMatch[], fallback: number): number {
  const { total, weights } = weightedStats(matches);
  return weights === 0 ? fallback : total / weights;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

/**
 * Agrège les matchs d'un player en une note de saison et un profil de jeu.
 * `matches` compte les rencontres jouées, `ratedMatches` celles qui ont une note.
 */
export function summarisePlayer(participationId: string, matches: RatedMatch[]): PlayerRatingSummary {
  const rated = matches.filter((match) => Number.isFinite(match.rating) && match.rating > 0);
  const withStats = rated.filter((match) => match.hasStats);

  const goalsPerMatch = mean(matches.map((match) => match.goalsFor), 0);
  const concededPerMatch = mean(matches.map((match) => match.goalsAgainst), 0);
  const cleanSheetRate = matches.length === 0
    ? 0
    : matches.filter((match) => match.goalsAgainst === 0).length / matches.length;
  const wins = matches.filter((match) => match.goalsFor > match.goalsAgainst).length;
  const draws = matches.filter((match) => match.goalsFor === match.goalsAgainst).length;
  const losses = matches.length - wins - draws;
  const shotsOnTargetPerMatch = mean(
    withStats.map((match) => match.stats?.shotsOnTarget ?? RATING_NEUTRAL.shotsOnTarget),
    RATING_NEUTRAL.shotsOnTarget,
  );
  const possession = mean(
    withStats.map((match) => match.stats?.possession ?? RATING_NEUTRAL.possession),
    RATING_NEUTRAL.possession,
  );
  const passAccuracy = mean(
    withStats.map((match) => match.stats?.passAccuracy ?? RATING_NEUTRAL.passAccuracy),
    RATING_NEUTRAL.passAccuracy,
  );

  const rawAverage = round1(weightedMean(rated, 0));
  const weighted = weightedStats(rated);
  const shrunk = weighted.weights === 0
    ? rawAverage
    : (weighted.total + RATING_SHRINKAGE_K * RATING_TARGET) / (weighted.weights + RATING_SHRINKAGE_K);

  return {
    participationId,
    matches: matches.length,
    ratedMatches: rated.length,
    statsMatches: withStats.length,
    average: rated.length === 0 ? 0 : round1(shrunk),
    rawAverage,
    confidence: round2(Math.min(1, rated.length / RATING_CONFIDENCE_MATCHES)),
    coverage: rated.length === 0 ? 0 : round2(withStats.length / rated.length),
    goalsPerMatch: Math.round(goalsPerMatch * 100) / 100,
    concededPerMatch: Math.round(concededPerMatch * 100) / 100,
    cleanSheetRate: Math.round(cleanSheetRate * 100) / 100,
    shotsOnTargetPerMatch: Math.round(shotsOnTargetPerMatch * 100) / 100,
    possession: Math.round(possession),
    passAccuracy: Math.round(passAccuracy),
    wins,
    draws,
    losses,
    attack: clamp01((goalsPerMatch / 2.5) * 0.55 + (shotsOnTargetPerMatch / 7) * 0.45),
    control: clamp01(((possession - 35) / 30) * 0.5 + ((passAccuracy - 60) / 30) * 0.5),
    defence: clamp01((1 - Math.min(concededPerMatch, 3) / 3) * 0.6 + cleanSheetRate * 0.4),
  };
}

export type PerformanceParts = {
  /** Points par match ramenés sur 3 (0..1). */
  result: number;
  /** Buts marqués par match ramenés sur 4 (0..1). */
  attack: number;
  /** Buts encaissés par match inversés (0..1). */
  defence: number;
  /** Performance moyenne par match (0..1). */
  match: number;
  /** Volume de matchs ramené sur 15 (0..1). */
  volume: number;
  /** Performance de saison (0..100). */
  score: number;
};

/**
 * Performance de saison, calculable depuis n'importe quel résumé (TS) et
 * depuis `csf_season_stats` (SQL). Le résultat vaut 45 %, l'attaque 30 %,
 * la défense 25 % ; le volume de matchs pèse un quart du total.
 */
export function performanceParts(summary: PlayerRatingSummary): PerformanceParts {
  const matches = summary.matches;
  if (matches === 0) {
    return { result: 0, attack: 0, defence: 0, match: 0, volume: 0, score: 0 };
  }
  const pointsPerMatch = (3 * summary.wins + summary.draws) / matches;
  const result = clamp01(pointsPerMatch / 3);
  const attack = clamp01(Math.min(summary.goalsPerMatch, 4) / 4);
  const defence = clamp01(1 - Math.min(summary.concededPerMatch, 4) / 4);
  const match = PERFORMANCE_WEIGHTS.result * result
    + PERFORMANCE_WEIGHTS.attack * attack
    + PERFORMANCE_WEIGHTS.defence * defence;
  const volume = clamp01(matches / PERFORMANCE_FULL_MATCHES);
  const score = 100 * ((1 - PERFORMANCE_VOLUME_WEIGHT) * match + PERFORMANCE_VOLUME_WEIGHT * volume);
  return {
    result: round2(result),
    attack: round2(attack),
    defence: round2(defence),
    match: round2(match),
    volume: round2(volume),
    score: round1(score),
  };
}

export function performanceScore(summary: PlayerRatingSummary): number {
  return performanceParts(summary).score;
}

function performanceMatchWeight(match: RatedMatch): number {
  return match.performanceWeight ?? (match.main === false ? 0 : 1);
}

/**
 * Performance pondérée par match. Contrairement à `performanceScore`, qui part
 * d'un résumé de participations, cette version accepte les matchs de plusieurs
 * compétitions et donne au Week-end Challenge son poids réduit.
 */
export function weightedPerformanceScore(matches: RatedMatch[]): number {
  let points = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let played = 0;

  for (const match of matches) {
    const weight = performanceMatchWeight(match);
    if (weight <= 0) continue;
    const result = match.goalsFor > match.goalsAgainst ? 3 : match.goalsFor === match.goalsAgainst ? 1 : 0;
    points += result * weight;
    goalsFor += match.goalsFor * weight;
    goalsAgainst += match.goalsAgainst * weight;
    played += weight;
  }

  if (played === 0) return 0;

  const result = clamp01((points / played) / 3);
  const attack = clamp01(Math.min(goalsFor / played, 4) / 4);
  const defence = clamp01(1 - Math.min(goalsAgainst / played, 4) / 4);
  const match = PERFORMANCE_WEIGHTS.result * result
    + PERFORMANCE_WEIGHTS.attack * attack
    + PERFORMANCE_WEIGHTS.defence * defence;
  const volume = clamp01(played / PERFORMANCE_FULL_MATCHES);
  return round1(100 * ((1 - PERFORMANCE_VOLUME_WEIGHT) * match + PERFORMANCE_VOLUME_WEIGHT * volume));
}

/** Note normalisée 0..100 : 4,0 → 0, 8,0 → 100. */
export function ratingScore(rating: number): number {
  return clamp(((rating - 4) / 4) * 100, 0, 100);
}

export type LineupRoleScore = { role: 'GK' | 'DEF' | 'MID' | 'ATT'; score: number };

/**
 * Score par poste : le profil de jeu décide du poste, la note tranche entre
 * joueurs de même profil. Une équipe qui gagne 4-0 domine partout : son profil
 * est ambigu, et c'est assumé — le onze reste une lecture, pas une vérité.
 */
export function roleScores(summary: PlayerRatingSummary): LineupRoleScore[] {
  if (summary.ratedMatches === 0) return [];
  const rating = summary.average;
  // Le même poids de note dans chaque poste : le classement des postes ne
  // change pas, seule la comparaison entre joueurs d'un même poste en dépend.
  // À 1,2, la note passe devant le profil — un 6,6 équilibré devance un 6,0
  // taillé pour le poste — sans que le profil devienne décoratif.
  const note = rating * 1.2;
  return [
    { role: 'GK', score: summary.defence * 1.8 + note },
    { role: 'DEF', score: summary.defence * 1.6 + summary.control * 0.3 + note },
    { role: 'MID', score: summary.control * 1.6 + summary.attack * 0.3 + note },
    { role: 'ATT', score: summary.attack * 2.0 + note },
  ];
}

/**
 * Poste le plus naturel d'un player, pour l'affichage et le tri.
 *
 * À égalité exacte entre gardien et poste de champ (un club qui encaisse peu
 * sans produire de jeu obtient les deux mêmes scores), le poste de champ est
 * retenu : il n'occupe pas l'unique place de gardien du onze.
 */
export function preferredRole(summary: PlayerRatingSummary): 'GK' | 'DEF' | 'MID' | 'ATT' {
  const scores = roleScores(summary);
  if (scores.length === 0) return 'MID';
  const best = scores.reduce((top, current) => (current.score > top.score ? current : top));
  if (best.role !== 'GK') return best.role;
  const outfield = scores
    .filter((score) => score.role !== 'GK')
    .reduce((top, current) => (current.score > top.score ? current : top));
  return outfield.score >= best.score ? outfield.role : 'GK';
}

/** Meilleur poste de champ : un gardien qui n'a pas la place joue devant. */
export function outfieldRole(summary: PlayerRatingSummary): 'DEF' | 'MID' | 'ATT' {
  const scores = roleScores(summary).filter((score) => score.role !== 'GK');
  if (scores.length === 0) return 'MID';
  return scores.reduce((top, current) => (current.score > top.score ? current : top)).role as 'DEF' | 'MID' | 'ATT';
}

/** Note affichable : « 7,4 » plutôt que « 7.4 ». */
export function formatRating(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

/** Part des matchs notés couverts par des statistiques, en pourcentage. */
export function coverageLabel(summary: PlayerRatingSummary): string {
  return `${Math.round(summary.coverage * 100)} %`;
}
