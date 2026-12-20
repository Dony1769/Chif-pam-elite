import type { ChampionshipMatch } from './championship-view';
import { lineupCandidates } from './lineup';

/** Taille du classement affiché : au-delà, un mouvement ne se voit plus. */
const TOP_PLAYERS_LIMIT = 20;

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
 * Compare le classement actuel à celui d'avant le dernier changement réel.
 *
 * La référence n'est pas « le dernier match validé » : un résultat qui ne touche
 * aucun des vingt premiers remettrait toutes les flèches à zéro. On remonte les
 * instants de validation du plus récent au plus ancien et on retient le premier
 * où le top 20 différait : les flèches décrivent donc ce qui a bougé, et elles
 * restent affichées tant que rien d'autre ne bouge.
 */
export function computeRatingMoves(
  matches: ChampionshipMatch[],
  limit = TOP_PLAYERS_LIMIT,
  maxSteps = 40,
): RatingMoves {
  const stamps = Array.from(new Set(
    matches
      .map((match) => match.validatedAt ?? null)
      .filter((stamp): stamp is string => Boolean(stamp)),
  )).sort();
  if (stamps.length === 0) return { ready: false, cutoff: null, moves: new Map() };

  const current = lineupCandidates(matches);
  const currentTop = current.slice(0, limit).map((candidate) => candidate.participationId).join('|');

  for (let step = 1; step <= Math.min(stamps.length, maxSteps); step += 1) {
    const cutoff = stamps[stamps.length - step];
    const before = matches.filter((match) => Boolean(match.validatedAt) && (match.validatedAt as string) < cutoff);
    const previous = lineupCandidates(before);
    const previousTop = previous.slice(0, limit).map((candidate) => candidate.participationId).join('|');
    if (previousTop === currentTop) continue;
    if (!movesReady(previous.map((candidate) => candidate.participationId))) {
      return { ready: false, cutoff, moves: new Map() };
    }
    return {
      ready: true,
      cutoff,
      moves: rankMoves(current.map((candidate) => candidate.participationId), previous.map((candidate) => candidate.participationId)),
    };
  }

  return { ready: true, cutoff: stamps[stamps.length - 1], moves: rankMoves(current.map((c) => c.participationId), current.map((c) => c.participationId)) };
}
