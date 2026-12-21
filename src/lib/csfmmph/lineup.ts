import type { ChampionshipMatch, LineupPlayer, LineupRole, LineupSlot } from './championship-view';
import {
  matchRating,
  roleScores,
  summarisePlayer,
  type LineupRoleScore,
  type PlayerRatingSummary,
  type RatedMatch,
} from './ratings';

const SLOT_LABELS: Record<LineupRole, string[]> = {
  GK: ['Gardien'],
  DEF: ['Latéral gauche', 'Défenseur central', 'Défenseur central', 'Latéral droit'],
  MID: ['Milieu gauche', 'Milieu axial', 'Milieu droit'],
  ATT: ['Ailier gauche', 'Avant-centre', 'Ailier droit'],
};

const DISPLAY_ORDER: LineupRole[] = ['ATT', 'MID', 'DEF', 'GK'];
const PICK_ORDER: LineupRole[] = ['GK', 'DEF', 'MID', 'ATT'];

export type LineupCandidate = {
  participationId: string;
  memberId: string | null;
  name: string;
  code: string;
  clubName: string | null;
  logoPath: string | null;
  goals: number;
  conceded: number;
  cleanSheets: number;
  summary: PlayerRatingSummary;
};

function emptySlots(): LineupSlot[] {
  return DISPLAY_ORDER.flatMap((role) => SLOT_LABELS[role].map((label, index) => ({
    id: `${role}-${index}`,
    role,
    label,
    player: null,
  })));
}

/**
 * Notes d'un match pour les deux camps. Un match non compté (ouvert, reporté,
 * annulé) ne produit aucune note : seule une rencontre validée compte.
 */
export function ratedMatchesOf(matches: ChampionshipMatch[], matchday?: number | null): RatedMatch[] {
  const rows: RatedMatch[] = [];
  for (const match of matches) {
    if (!match.counted || match.homeScore === null || match.awayScore === null) continue;
    if (matchday !== undefined && matchday !== null && match.matchday !== matchday) continue;
    if (!match.home || !match.away) continue;

    const homeStats = match.stats?.home ?? null;
    const awayStats = match.stats?.away ?? null;

    const home = matchRating({
      goalsFor: match.homeScore,
      goalsAgainst: match.awayScore,
      stats: homeStats,
      opponent: awayStats,
    });
    const away = matchRating({
      goalsFor: match.awayScore,
      goalsAgainst: match.homeScore,
      stats: awayStats,
      opponent: homeStats,
    });

    rows.push({
      participationId: match.home.participationId,
      goalsFor: match.homeScore,
      goalsAgainst: match.awayScore,
      rating: home.total,
      hasStats: home.hasStats,
      stats: homeStats,
      weight: match.weight ?? 1,
    });
    rows.push({
      participationId: match.away.participationId,
      goalsFor: match.awayScore,
      goalsAgainst: match.homeScore,
      rating: away.total,
      hasStats: away.hasStats,
      stats: awayStats,
      weight: match.weight ?? 1,
    });
  }
  return rows;
}

/** Agrège les notes d'un ensemble de matchs en candidats au onze. */
export function lineupCandidates(matches: ChampionshipMatch[], matchday?: number | null): LineupCandidate[] {
  const rows = ratedMatchesOf(matches, matchday);
  const byPlayer = new Map<string, { rows: RatedMatch[]; identity: ChampionshipMatch['home'] }>();

  for (const match of matches) {
    if (matchday !== undefined && matchday !== null && match.matchday !== matchday) continue;
    for (const side of [match.home, match.away]) {
      if (!side) continue;
      const entry = byPlayer.get(side.participationId) ?? { rows: [], identity: side };
      byPlayer.set(side.participationId, entry);
    }
  }

  for (const row of rows) {
    const entry = byPlayer.get(row.participationId);
    if (entry) entry.rows.push(row);
  }

  const candidates: LineupCandidate[] = [];
  for (const [participationId, entry] of byPlayer) {
    if (entry.rows.length === 0) continue;
    candidates.push({
      participationId,
      memberId: entry.identity?.memberId ?? null,
      name: entry.identity?.nickname ?? participationId,
      code: entry.identity?.code ?? '',
      clubName: entry.identity?.clubName ?? null,
      logoPath: entry.identity?.logoPath ?? null,
      goals: entry.rows.reduce((total, row) => total + row.goalsFor, 0),
      conceded: entry.rows.reduce((total, row) => total + row.goalsAgainst, 0),
      cleanSheets: entry.rows.filter((row) => row.goalsAgainst === 0).length,
      summary: summarisePlayer(participationId, entry.rows),
    });
  }
  return candidates.sort((left, right) => right.summary.average - left.summary.average);
}

function toPlayer(candidate: LineupCandidate): LineupPlayer {
  return {
    participationId: candidate.participationId,
    name: candidate.name,
    code: candidate.code,
    clubName: candidate.clubName,
    logoPath: candidate.logoPath,
    rating: candidate.summary.average,
    played: candidate.summary.matches,
    goals: candidate.goals,
    conceded: candidate.conceded,
    cleanSheets: candidate.cleanSheets,
  };
}

/**
 * Onze 4-3-3 construit sur les notes.
 *
 * Premier passage : chaque joueur rejoint son meilleur poste, du meilleur score
 * au moins bon. Second passage : les postes encore libres acceptent les joueurs
 * dont le profil s'en approche, pour qu'un effectif réduit reste lisible.
 *
 * `maxPerPlayer` ne concerne que le **meilleur** player de l'ensemble : lui seul
 * peut occuper deux places dans un championnat (`maxPerPlayer: 2`). Tous les
 * autres gardent une seule place. Quand plusieurs ligues sont réunies, la valeur
 * par défaut (1) s'applique : personne ne double. Un poste sans candidat reste vide.
 */
export function buildXi(
  candidates: LineupCandidate[],
  options?: { maxPerPlayer?: number; minRating?: number },
): LineupSlot[] {
  const maxPerPlayer = options?.maxPerPlayer ?? 1;
  const slots = emptySlots();
  const scored = scoredCandidates(candidates, options?.minRating ?? 0);
  if (scored.length === 0) return slots;

  const leaderId = scored.reduce(
    (best, entry) => (entry.candidate.summary.average > best.candidate.summary.average ? entry : best),
    scored[0],
  ).candidate.participationId;
  const limitFor = (participationId: string) =>
    (participationId === leaderId ? Math.max(1, maxPerPlayer) : 1);

  fillSlots(slots, scored, new Map(), limitFor);
  return slots;
}

/** Le banc : un remplaçant par ligne, deux devant — cinq places au total. */
export const BENCH_SHAPE: LineupRole[] = ['GK', 'DEF', 'MID', 'ATT', 'ATT'];

const BENCH_LABEL: Record<LineupRole, string> = {
  GK: 'Gardien',
  DEF: 'Défenseur',
  MID: 'Milieu',
  ATT: 'Attaquant',
};

/**
 * Remplaçants, choisis après le onze avec les mêmes notes de poste.
 *
 * `used` porte les joueurs déjà titulaires : un remplaçant ne peut pas être sur
 * le terrain, même s'il vaut mieux que le dernier retenu. Une place sans
 * candidat éligible reste vide.
 */
export function buildBench(
  candidates: LineupCandidate[],
  options?: { minRating?: number; used?: Iterable<string> },
): LineupSlot[] {
  const slots: LineupSlot[] = BENCH_SHAPE.map((role, index) => ({
    id: `bench-${role.toLowerCase()}-${index}`,
    role,
    label: BENCH_LABEL[role],
    player: null,
  }));

  const scored = scoredCandidates(candidates, options?.minRating ?? 0);
  if (scored.length === 0) return slots;

  const used = new Map<string, number>();
  for (const participationId of options?.used ?? []) {
    used.set(participationId, (used.get(participationId) ?? 0) + 1);
  }
  fillSlots(slots, scored, used, () => 1);
  return slots;
}

type ScoredCandidate = {
  candidate: LineupCandidate;
  scores: LineupRoleScore[];
  bestRole: LineupRole;
  bestScore: number;
};

function scoredCandidates(candidates: LineupCandidate[], minRating: number): ScoredCandidate[] {
  return candidates
    .filter((candidate) => candidate.summary.ratedMatches > 0 && candidate.summary.average >= minRating)
    .map((candidate) => {
      const scores = roleScores(candidate.summary);
      const best = scores.reduce((top, current) => (current.score > top.score ? current : top), scores[0]);
      return { candidate, scores, bestRole: best.role, bestScore: best.score };
    });
}

function fillSlots(
  slots: LineupSlot[],
  scored: ScoredCandidate[],
  used: Map<string, number>,
  limitFor: (participationId: string) => number,
): void {
  const scoreFor = (entry: ScoredCandidate, role: LineupRole) =>
    entry.scores.find((score) => score.role === role)?.score ?? 0;

  const take = (role: LineupRole, strict: boolean): void => {
    for (const slot of slots.filter((candidate) => candidate.role === role && !candidate.player)) {
      const pool = scored
        .filter((entry) => (used.get(entry.candidate.participationId) ?? 0) < limitFor(entry.candidate.participationId))
        .filter((entry) => (strict ? entry.bestRole === role : true))
        .sort((left, right) => scoreFor(right, role) - scoreFor(left, role));
      const pick = pool[0];
      if (!pick) return;
      slot.player = toPlayer(pick.candidate);
      used.set(pick.candidate.participationId, (used.get(pick.candidate.participationId) ?? 0) + 1);
    }
  };

  for (const role of PICK_ORDER) take(role, true);
  for (const role of PICK_ORDER) take(role, false);
}

/** Onze d'une journée (ou de toute la saison quand `matchday` est absent). */
export function buildXiFromMatches(
  matches: ChampionshipMatch[],
  matchday?: number | null,
  options?: { maxPerPlayer?: number; minRating?: number },
): LineupSlot[] {
  return buildXi(lineupCandidates(matches, matchday), options);
}

/** Meilleure note d'une journée, pour les repères d'affichage. */
export function bestRating(candidates: LineupCandidate[]): number {
  return candidates.reduce((best, candidate) => Math.max(best, candidate.summary.average), 0);
}
