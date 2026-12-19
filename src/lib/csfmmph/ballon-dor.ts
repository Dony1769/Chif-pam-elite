/**
 * Règles du bulletin, en fonctions pures : le composant ne décide rien, il
 * affiche. Les mêmes bornes existent en SQL (`csf_cast_ballon_dor_ballot`).
 */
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

/** Score final affiché : 50 % vote, 30 % notes, 20 % performances. */
export function finalScore(input: { votePoints: number; bestVotePoints: number; rating: number; performance: number }): number {
  const voteNorm = input.bestVotePoints > 0 ? (100 * input.votePoints) / input.bestVotePoints : 0;
  const ratingNorm = Math.min(100, Math.max(0, ((input.rating - 4) / 4) * 100));
  const perf = Math.min(100, Math.max(0, input.performance));
  return 0.5 * voteNorm + 0.3 * ratingNorm + 0.2 * perf;
}
