import { playerKey, type LineupCandidate } from './lineup';
import { coverageLabel, preferredRole } from './ratings';
import type { RankMove } from './rating-moves';

export type RatingRow = {
  id: string;
  rank: number;
  name: string;
  club: string | null;
  roleLabel: string;
  matches: number;
  rating: number;
  coverage: string;
  /** Places gagnées (positif) ou perdues ; null quand aucune place n'est comparable. */
  move: number | null;
  /** false : aucune référence de classement, on affiche un tiret. */
  moveTracked: boolean;
};

const ROLE_LABEL: Record<'GK' | 'DEF' | 'MID' | 'ATT', string> = {
  GK: 'Gardien',
  DEF: 'Défenseur',
  MID: 'Milieu',
  ATT: 'Attaquant',
};

function byRating(left: LineupCandidate, right: LineupCandidate): number {
  return right.summary.average - left.summary.average
    || right.summary.matches - left.summary.matches
    || left.name.localeCompare(right.name, 'fr');
}

export function ratingRows(
  candidates: LineupCandidate[],
  limit: number,
  moves?: Map<string, RankMove>,
): RatingRow[] {
  return [...candidates].sort(byRating).slice(0, limit).map((candidate, index) => ({
    id: candidate.participationId,
    rank: index + 1,
    name: candidate.name,
    club: candidate.clubName,
    roleLabel: ROLE_LABEL[preferredRole(candidate.summary)],
    matches: candidate.summary.matches,
    rating: Number(candidate.summary.average.toFixed(2)),
    coverage: coverageLabel(candidate.summary),
    move: moves?.get(playerKey(candidate))?.delta ?? null,
    moveTracked: Boolean(moves),
  }));
}
