export type BallonDorBoardRow = {
  id: string;
  rank: number;
  name: string;
  code: string;
  club: string | null;
  matches: number;
  rating: number;
  performance: number;
  honours: number;
  /** Points de vote, renseignés sur le classement officiel. */
  votePoints?: number;
  /** Valeur de nomination, ou score final quand le classement est officiel. */
  score: number;
};

type ContenderLike = {
  memberId: string | null;
  name: string;
  code: string;
  clubName: string | null;
  summary: { average: number; matches: number };
  performance?: number;
  honoursScore?: number;
  value?: number;
};

type OfficialLike = {
  memberId: string;
  nickname: string;
  communityCode: string;
  club: string;
  matches: number;
  rating: number;
  performance: number;
  honours: number;
  score: number;
  place: number;
  votePoints?: number;
};

export function buildContenderRows(candidates: ContenderLike[], limit = 20): BallonDorBoardRow[] {
  return [...candidates]
    .sort((left, right) => (right.value ?? 0) - (left.value ?? 0) || left.name.localeCompare(right.name, 'fr'))
    .slice(0, limit)
    .map((candidate, index) => ({
      id: candidate.memberId ?? candidate.name,
      rank: index + 1,
      name: candidate.name,
      code: candidate.code,
      club: candidate.clubName,
      matches: candidate.summary.matches,
      rating: candidate.summary.average,
      performance: candidate.performance ?? 0,
      honours: candidate.honoursScore ?? 0,
      score: candidate.value ?? 0,
    }));
}

export function buildOfficialRows(ranking: OfficialLike[]): BallonDorBoardRow[] {
  return [...ranking]
    .sort((left, right) => left.place - right.place)
    .map((row) => ({
      id: row.memberId,
      rank: row.place,
      name: row.nickname,
      code: row.communityCode,
      club: row.club,
      matches: row.matches,
      rating: row.rating,
      performance: row.performance,
      honours: row.honours,
      votePoints: row.votePoints,
      score: row.score,
    }));
}
