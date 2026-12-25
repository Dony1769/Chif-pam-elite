/**
 * Règles du bulletin, en fonctions pures : le composant ne décide rien, il
 * affiche. Les mêmes bornes existent en SQL (`csf_cast_ballon_dor_ballot`).
 */
import { ratingScore } from './ratings';

export const BALLOT_SIZE = 3;
export const BALLOT_POINTS = [5, 3, 1] as const;

export function addPick(picks: readonly string[], memberId: string, selfId: string): string[] {
  if (memberId === selfId) return [...picks];
  if (picks.includes(memberId)) return [...picks];
  if (picks.length >= BALLOT_SIZE) return [...picks];
  return [...picks, memberId];
}

export function removePick(picks: readonly string[], memberId: string): string[] {
  return picks.filter((value) => value !== memberId);
}

export function movePick(picks: readonly string[], index: number, delta: number): string[] {
  const target = index + delta;
  if (index < 0 || index >= picks.length || target < 0 || target >= picks.length) return [...picks];
  const next = [...picks];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function ballotPoints(picks: readonly string[]): number {
  return picks.slice(0, BALLOT_SIZE).reduce((total, _pick, index) => total + BALLOT_POINTS[index], 0);
}

export function isBallotComplete(picks: readonly string[]): boolean {
  return picks.length === BALLOT_SIZE;
}

/** Rang (1..3) occupé par un nommé, 0 quand il n'est pas classé. */
export function pickRankOf(picks: readonly string[], memberId: string): number {
  const index = picks.indexOf(memberId);
  return index >= 0 && index < BALLOT_SIZE ? index + 1 : 0;
}

/** Prochaine place libre du bulletin, `null` quand les trois sont prises. */
export function nextPickRank(picks: readonly string[]): number | null {
  return picks.length >= BALLOT_SIZE ? null : picks.length + 1;
}

/** Statistiques de saison d'un nommé, telles que la base les agrège. */
export type NomineeSeasonStats = {
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  competitions: number;
  /** Moyennes par match, `null` quand aucun relevé n'existe. */
  shotsOnTarget: number | null;
  possession: number | null;
  passAccuracy: number | null;
};

export type NomineeStatLine = {
  key: string;
  label: string;
  value: string;
  detail?: string;
};

function percent(part: number, total: number): string {
  if (total <= 0) return '—';
  return `${Math.round((100 * part) / total)} %`;
}

/**
 * Lignes affichées dans le volet d'un nommé : la saison en un coup d'œil.
 * Sans agrégat (base en retard ou joueur sans match compté), on retombe sur la
 * note et le nombre de matchs de la nomination plutôt que d'afficher des zéros.
 */
export function nomineeStatLines(input: {
  rating: number;
  matches: number;
  stats: NomineeSeasonStats | null;
}): NomineeStatLine[] {
  const { stats } = input;
  if (!stats || stats.matches === 0) {
    return [
      { key: 'note', label: 'Note de saison', value: input.rating.toFixed(2) },
      { key: 'matches', label: 'Matchs', value: String(input.matches) },
    ];
  }

  return [
    { key: 'note', label: 'Note de saison', value: input.rating.toFixed(2) },
    { key: 'matches', label: 'Matchs', value: String(stats.matches), detail: `${stats.competitions} compétition(s)` },
    {
      key: 'record',
      label: 'Bilan',
      value: `${stats.wins}V · ${stats.draws}N · ${stats.losses}D`,
      detail: `${percent(stats.wins, stats.matches)} de victoires`,
    },
    {
      key: 'goals',
      label: 'Buts',
      value: `${stats.goalsFor} / ${stats.goalsAgainst}`,
      detail: 'pour / contre',
    },
    {
      key: 'clean-sheets',
      label: 'Clean sheets',
      value: String(stats.cleanSheets),
      detail: percent(stats.cleanSheets, stats.matches),
    },
    {
      key: 'shots',
      label: 'Tirs cadrés',
      value: stats.shotsOnTarget === null ? '—' : `${stats.shotsOnTarget.toFixed(1)}/match`,
    },
    {
      key: 'possession',
      label: 'Possession',
      value: stats.possession === null ? '—' : `${stats.possession} %`,
    },
    {
      key: 'passes',
      label: 'Passes réussies',
      value: stats.passAccuracy === null ? '—' : `${stats.passAccuracy} %`,
    },
  ];
}

/**
 * Pondération du score final. La RPC `csf_ballon_dor_ranking` porte la même :
 * toute retouche ici demande une migration qui la remplace.
 */
export const FINAL_SCORE_WEIGHTS = { vote: 35, rating: 25, performance: 30, honours: 10 } as const;

/** Libellé affiché sous le classement et la révélation. */
export const FINAL_SCORE_FORMULA =
  `${FINAL_SCORE_WEIGHTS.vote} % vote · ${FINAL_SCORE_WEIGHTS.rating} % notes · ${FINAL_SCORE_WEIGHTS.performance} % performances · ${FINAL_SCORE_WEIGHTS.honours} % palmarès`;

/** Valeur d'un joueur avant le vote : 45 % note, 40 % performance, 15 % palmarès. */
export const PLAYER_VALUE_WEIGHTS = { rating: 45, performance: 40, honours: 15 } as const;

/** Un joueur doit avoir joué au moins trois matchs principaux pour être nommé. */
export const MIN_AWARD_MATCHES = 3;

export function playerValue(input: { rating: number; performance: number; honours: number }): number {
  const ratingNorm = ratingScore(input.rating);
  const perf = Math.min(100, Math.max(0, input.performance));
  const honours = Math.min(100, Math.max(0, input.honours));
  return (PLAYER_VALUE_WEIGHTS.rating / 100) * ratingNorm
    + (PLAYER_VALUE_WEIGHTS.performance / 100) * perf
    + (PLAYER_VALUE_WEIGHTS.honours / 100) * honours;
}

/** Score final affiché : 35 % vote, 25 % notes, 30 % performances, 10 % palmarès. */
export function finalScore(input: {
  votePoints: number;
  bestVotePoints: number;
  rating: number;
  performance: number;
  honours?: number;
}): number {
  const voteNorm = input.bestVotePoints > 0 ? (100 * input.votePoints) / input.bestVotePoints : 0;
  const ratingNorm = ratingScore(input.rating);
  const perf = Math.min(100, Math.max(0, input.performance));
  const honours = Math.min(100, Math.max(0, input.honours ?? 0));
  return (FINAL_SCORE_WEIGHTS.vote / 100) * voteNorm
    + (FINAL_SCORE_WEIGHTS.rating / 100) * ratingNorm
    + (FINAL_SCORE_WEIGHTS.performance / 100) * perf
    + (FINAL_SCORE_WEIGHTS.honours / 100) * honours;
}
