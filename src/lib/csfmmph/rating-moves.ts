import type { ChampionshipMatch } from './championship-view';
import { lineupCandidates } from './lineup';

/**
 * Mouvements au classement des notes.
 *
 * La référence est le classement juste avant le dernier résultat validé : c'est
 * le seul repère qui ait un sens sportif (« ce que ce match a changé »). Un
 * player absent de la référence n'a pas encore de place à comparer : `delta`
 * vaut `null` et l'affichage montre la flèche sans nombre.
 */
export type RankMove = {
  previousRank: number | null;
  /** Places gagnées (positif) ou perdues (négatif). */
  delta: number | null;
};

export function rankMoves(
  current: readonly string[],
  previous: readonly string[],
): Map<string, RankMove> {
  const index = new Map<string, number>();
  previous.forEach((id, position) => {
    if (!index.has(id)) index.set(id, position + 1);
  });

  const moves = new Map<string, RankMove>();
  current.forEach((id, position) => {
    const previousRank = index.get(id) ?? null;
    moves.set(id, {
      previousRank,
      delta: previousRank === null ? null : previousRank - (position + 1),
    });
  });
  return moves;
}

/** Une référence d'au moins deux players est nécessaire pour parler de mouvement. */
export function movesReady(previous: readonly string[]): boolean {
  return previous.length >= 2;
}

export type MoveDirection = 'up' | 'down' | 'flat' | 'new';

export function moveDirection(delta: number | null): MoveDirection {
  if (delta === null) return 'new';
  if (delta > 0) return 'up';
  if (delta < 0) return 'down';
  return 'flat';
}

export type RatingMoves = {
  /** false tant que deux résultats validés ne permettent pas de comparer. */
  ready: boolean;
  /** Horodatage du dernier résultat validé servant de frontière. */
  cutoff: string | null;
  moves: Map<string, RankMove>;
};

/**
 * Compare le classement actuel à celui d'avant le dernier résultat validé.
 * Le repère est le dernier `validated_at` : tout ce qui a été validé à cet
 * instant est exclu de la référence, donc le mouvement décrit exactement ce que
 * la dernière validation a changé.
 */
export function computeRatingMoves(matches: ChampionshipMatch[]): RatingMoves {
  const cutoff = matches
    .map((match) => match.validatedAt ?? null)
    .filter((stamp): stamp is string => Boolean(stamp))
    .sort()
    .at(-1) ?? null;
  if (!cutoff) return { ready: false, cutoff: null, moves: new Map() };

  const before = matches.filter((match) => Boolean(match.validatedAt) && (match.validatedAt as string) < cutoff);
  const previous = lineupCandidates(before).map((candidate) => candidate.participationId);
  if (!movesReady(previous)) return { ready: false, cutoff, moves: new Map() };

  return {
    ready: true,
    cutoff,
    moves: rankMoves(lineupCandidates(matches).map((candidate) => candidate.participationId), previous),
  };
}
