import type { ChampionshipMatch, LineupPlayer, LineupRole, LineupSlot } from './championship-view';
import {
  matchRating,
  preferredRole,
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

/**
 * Onze des ligues réunies : chaque ligue compose d'abord son onze, puis les
 * lignes se comparent entre ligues — gardien contre gardiens, défenseurs contre
 * défenseurs, milieux contre milieux, attaquants contre attaquants.
 *
 * Le onze d'une ligue n'a pas de banc : son meilleur player y comble la place
 * restée vide et apparaît donc deux fois. Ce doublon est un bouche-trou, pas un
 * second poste — ici chaque joueur n'est retenu qu'une fois, au poste qu'il
 * occupe vraiment, et les autres joueurs partent au banc (`buildBench`). Sans
 * cela, l'attaquant déplacé en défense par le doublon perdrait sa place dans la
 * comparaison des attaquants.
 *
 * Aucun quota par ligue : une ligue qui domine une ligne y place deux ou trois
 * joueurs.
 */
export function buildCombinedXi(
  pools: LineupCandidate[][],
  options?: { minRating?: number },
): LineupSlot[] {
  const minRating = options?.minRating ?? 0;
  const slots = emptySlots();
  const scoredById = new Map<string, ScoredCandidate>();
  const placedByRole = new Map<LineupRole, string[]>();
  const placedIds = new Set<string>();

  for (const pool of pools) {
    for (const entry of scoredCandidates(pool, minRating)) {
      scoredById.set(entry.candidate.participationId, entry);
    }
    for (const slot of buildXi(pool, { minRating })) {
      const participationId = slot.player?.participationId;
      if (!participationId || placedIds.has(participationId)) continue;
      placedIds.add(participationId);
      const placed = placedByRole.get(slot.role) ?? [];
      placed.push(participationId);
      placedByRole.set(slot.role, placed);
    }
  }

  for (const role of PICK_ORDER) {
    const line = (placedByRole.get(role) ?? [])
      .map((participationId) => scoredById.get(participationId))
      .filter((entry): entry is ScoredCandidate => Boolean(entry))
      .sort((left, right) =>
        roleScoreOf(right, role) - roleScoreOf(left, role)
        || right.candidate.summary.average - left.candidate.summary.average
        || left.candidate.code.localeCompare(right.candidate.code));
    const targets = slots.filter((slot) => slot.role === role);
    line.slice(0, targets.length).forEach((entry, index) => {
      targets[index].player = toPlayer(entry.candidate);
    });
  }

  return slots;
}

/** Le banc : cinq places, dont au plus une de gardien. */
export const BENCH_SIZE = 5;

/** Forme des places laissées vides : le rail garde une lecture par ligne. */
const EMPTY_BENCH_SHAPE: LineupRole[] = ['GK', 'DEF', 'MID', 'ATT', 'ATT'];

const BENCH_LABEL: Record<LineupRole, string> = {
  GK: 'Gardien',
  DEF: 'Défenseur',
  MID: 'Milieu',
  ATT: 'Attaquant',
};

/**
 * Remplaçants, choisis après le onze.
 *
 * Le banc est un classement, pas une seconde composition : les places de champ
 * reviennent aux meilleures notes encore disponibles, et chaque carte porte le
 * poste du joueur (`preferredRole`), jamais celui de la place. Un gardien
 * occupe au plus une place — celle du meilleur gardien restant —, sinon les
 * profils défensifs, nombreux, évinceraient tout le monde de champ.
 *
 * `used` porte les joueurs déjà titulaires : un remplaçant ne peut pas être sur
 * le terrain, même s'il vaut mieux que le dernier retenu. Une place sans
 * candidat éligible reste vide.
 */
export function buildBench(
  candidates: LineupCandidate[],
  options?: { minRating?: number; used?: Iterable<string> },
): LineupSlot[] {
  const slots: LineupSlot[] = EMPTY_BENCH_SHAPE.map((role, index) => ({
    id: `bench-${index}`,
    role,
    label: BENCH_LABEL[role],
    player: null,
  }));

  const taken = new Set(options?.used ?? []);
  const available = scoredCandidates(candidates, options?.minRating ?? 0)
    .filter((entry) => !taken.has(entry.candidate.participationId));
  if (available.length === 0) return slots;

  const byStrength = (left: ScoredCandidate, right: ScoredCandidate) =>
    right.candidate.summary.average - left.candidate.summary.average
    || right.bestScore - left.bestScore
    || left.candidate.code.localeCompare(right.candidate.code);

  const isKeeper = (entry: ScoredCandidate) => preferredRole(entry.candidate.summary) === 'GK';
  const keepers = available
    .filter(isKeeper)
    .sort((left, right) => roleScoreOf(right, 'GK') - roleScoreOf(left, 'GK') || byStrength(left, right));
  const keeper = keepers.length > 0 ? keepers[0] : null;

  const picked = available
    .filter((entry) => !isKeeper(entry))
    .sort(byStrength)
    .slice(0, keeper ? BENCH_SIZE - 1 : BENCH_SIZE);
  if (keeper) picked.push(keeper);
  picked.sort(byStrength);

  picked.forEach((entry, index) => {
    const role = preferredRole(entry.candidate.summary);
    slots[index] = {
      id: `bench-${index}`,
      role,
      label: BENCH_LABEL[role],
      player: toPlayer(entry.candidate),
    };
  });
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

function roleScoreOf(entry: ScoredCandidate, role: LineupRole): number {
  return entry.scores.find((score) => score.role === role)?.score ?? 0;
}

function fillSlots(
  slots: LineupSlot[],
  scored: ScoredCandidate[],
  used: Map<string, number>,
  limitFor: (participationId: string) => number,
): void {
  const take = (role: LineupRole, strict: boolean): void => {
    for (const slot of slots.filter((candidate) => candidate.role === role && !candidate.player)) {
      const pool = scored
        .filter((entry) => (used.get(entry.candidate.participationId) ?? 0) < limitFor(entry.candidate.participationId))
        .filter((entry) => (strict ? entry.bestRole === role : true))
        .sort((left, right) => roleScoreOf(right, role) - roleScoreOf(left, role));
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
