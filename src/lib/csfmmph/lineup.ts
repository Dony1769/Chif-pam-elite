import type {
  ChampionshipMatch,
  ChampionshipSide,
  LineupPlayer,
  LineupRole,
  LineupSlot,
} from './championship-view';
import type { HonoursSummary } from './honours';
import {
  matchRating,
  outfieldRole,
  preferredRole,
  roleScores,
  summarisePlayer,
  weightedPerformanceScore,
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
  /** Fiche de toutes les compétitions (note de nomination). */
  summary: PlayerRatingSummary;
  /** Fiche des seules ligues principales + Ligue des Champions (éligibilité). */
  mainSummary?: PlayerRatingSummary;
  /** Performance pondérée : ligues/LdC à 1, Week-end Challenge à 0,45, Coupe du Nouvel An à 0,50. */
  performance?: number;
  /** Palmarès de l'édition : composante de la valeur de nomination au Ballon d'Or. */
  honours?: HonoursSummary | null;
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
      main: match.main,
      performanceWeight: match.performanceWeight,
    });
    rows.push({
      participationId: match.away.participationId,
      goalsFor: match.awayScore,
      goalsAgainst: match.homeScore,
      rating: away.total,
      hasStats: away.hasStats,
      stats: awayStats,
      weight: match.weight ?? 1,
      main: match.main,
      performanceWeight: match.performanceWeight,
    });
  }
  return rows;
}

/**
 * Identité d'un player. Un membre peut porter plusieurs participations dans la
 * même saison — la sienne et celle de la Ligue des Champions : les notes, les
 * matchs et le banc se comptent donc par membre, jamais par participation.
 */
export function playerKey(player: { memberId?: string | null; participationId: string }): string {
  return player.memberId ?? player.participationId;
}

/** Agrège les notes d'un ensemble de matchs en candidats au onze. */
export function lineupCandidates(matches: ChampionshipMatch[], matchday?: number | null): LineupCandidate[] {
  const rows = ratedMatchesOf(matches, matchday);
  const byPlayer = new Map<string, { rows: RatedMatch[]; sides: Map<string, ChampionshipSide> }>();
  const keyOf = new Map<string, string>();

  for (const match of matches) {
    if (matchday !== undefined && matchday !== null && match.matchday !== matchday) continue;
    for (const side of [match.home, match.away]) {
      if (!side) continue;
      const key = playerKey(side);
      keyOf.set(side.participationId, key);
      const entry = byPlayer.get(key) ?? { rows: [], sides: new Map() };
      entry.sides.set(side.participationId, side);
      byPlayer.set(key, entry);
    }
  }

  for (const row of rows) {
    const entry = byPlayer.get(keyOf.get(row.participationId) ?? row.participationId);
    if (entry) entry.rows.push(row);
  }

  const candidates: LineupCandidate[] = [];
  for (const entry of byPlayer.values()) {
    if (entry.rows.length === 0) continue;
    // La fiche retenue est la participation où le player a joué le plus de
    // matchs : c'est son club de la saison, pas celui d'une coupe.
    const played = new Map<string, number>();
    for (const row of entry.rows) played.set(row.participationId, (played.get(row.participationId) ?? 0) + 1);
    let identity: ChampionshipSide | null = null;
    let best = -1;
    for (const [participationId, side] of entry.sides) {
      const count = played.get(participationId) ?? 0;
      if (count > best) {
        best = count;
        identity = side;
      }
    }
    const participationId = identity?.participationId ?? entry.rows[0].participationId;
    const mainRows = entry.rows.filter((row) => row.main !== false);
    const summary = summarisePlayer(participationId, entry.rows);
    candidates.push({
      participationId,
      memberId: identity?.memberId ?? null,
      name: identity?.nickname ?? participationId,
      code: identity?.code ?? '',
      clubName: identity?.clubName ?? null,
      logoPath: identity?.logoPath ?? null,
      goals: entry.rows.reduce((total, row) => total + row.goalsFor, 0),
      conceded: entry.rows.reduce((total, row) => total + row.goalsAgainst, 0),
      cleanSheets: entry.rows.filter((row) => row.goalsAgainst === 0).length,
      summary,
      mainSummary: mainRows.length > 0 ? summarisePlayer(participationId, mainRows) : summary,
      performance: weightedPerformanceScore(entry.rows),
    });
  }
  return candidates.sort((left, right) => right.summary.average - left.summary.average);
}

function toPlayer(candidate: LineupCandidate): LineupPlayer {
  return {
    participationId: candidate.participationId,
    memberId: candidate.memberId,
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
 * Chaque joueur rejoint le poste où il a sa meilleure note. Si un concurrent y
 * marque plus de points que lui, il descend à son deuxième poste, puis au
 * troisième, jusqu'à trouver une place. Les postes arbitrent entre les
 * prétendants par le score du poste : un joueur ne perd donc sa place que devant
 * un joueur mieux noté à ce poste, et un spécialiste passe devant un joueur
 * replacé à score égal. C'est un appariement stable, pas un remplissage poste
 * par poste — la composition reste lisible quand l'effectif est large (24
 * players en Ligue des Champions).
 *
 * Une ligue à dix peut doubler son meilleur player pour compléter le onze
 * (`maxPerPlayer: 2` depuis `LineupBoard` et `SeasonXiPanel`). La Ligue des
 * Champions et l'onze officiel de la saison gardent `maxPerPlayer: 1` : personne
 * n'y occupe deux postes. Un effectif plus court que onze avec `maxPerPlayer: 1`
 * laisse des places vides.
 */
export function buildXi(
  candidates: LineupCandidate[],
  options?: { maxPerPlayer?: number; minRating?: number },
): LineupSlot[] {
  const maxPerPlayer = options?.maxPerPlayer ?? 1;
  const slots = emptySlots();
  const scored = scoredCandidates(candidates, options?.minRating ?? 0);
  if (scored.length === 0) return slots;

  const occupants = assignByPreference(slots, scored);

  // Un effectif plus court que le onze laisse des postes vides : le meilleur
  // player les comble (une ligue à dix joue à onze). Au-delà de `maxPerPlayer`,
  // il n'a plus droit à une place.
  if (maxPerPlayer > 1) {
    const leader = scored.reduce((best, entry) => (
      entry.candidate.summary.average > best.candidate.summary.average ? entry : best
    ), scored[0]);
    const leaderKey = playerKey(leader.candidate);
    let count = occupants.filter((entry) => entry !== null && playerKey(entry.candidate) === leaderKey).length;
    while (count < maxPerPlayer) {
      let target = -1;
      let bestScore = -Infinity;
      for (let index = 0; index < slots.length; index += 1) {
        if (occupants[index]) continue;
        const score = roleScoreOf(leader, slots[index].role);
        if (score > bestScore) {
          bestScore = score;
          target = index;
        }
      }
      if (target < 0) break;
      occupants[target] = leader;
      slots[target].player = toPlayer(leader.candidate);
      count += 1;
    }
  }
  return slots;
}

/**
 * Onze de la saison : chaque championnat compose d'abord son onze, puis les
 * lignes se comparent entre championnats — gardien contre gardiens, défenseurs
 * contre défenseurs, milieux contre milieux, attaquants contre attaquants.
 *
 * La note qui compte est celle de la **saison entière** : `overall` porte la
 * fiche fusionnée de chaque membre (tous ses matchs officiels, moyenne pondérée
 * par championnat). Un player à 6,6 en ligue et 7,6 en Ligue des Champions n'est
 * donc pas jugé sur 7,6 — sa note de saison est la moyenne des quatre matchs.
 * Sans `overall`, la fiche du championnat sert de note.
 *
 * Le onze d'un championnat sert de porte d'entrée : un player retenu dans son
 * championnat est comparé sur sa ligne, les autres partent au banc
 * (`buildBench`). Le doublon qu'une ligue à dix s'autorise pour combler un
 * poste vide n'est jamais repris ici — chaque player n'occupe qu'une place.
 *
 * Un membre porte une participation par compétition : la Ligue des Champions
 * ajoute donc une fiche au même joueur. Tout est indexé par membre, jamais par
 * participation, sinon un joueur pourrait occuper deux places. Aucun quota par
 * championnat : un championnat qui domine une ligne y place deux ou trois
 * joueurs.
 */
export function buildCombinedXi(
  pools: LineupCandidate[][],
  options?: { minRating?: number; overall?: LineupCandidate[] },
): LineupSlot[] {
  const minRating = options?.minRating ?? 0;
  const slots = emptySlots();
  const scoredById = new Map<string, ScoredCandidate>();
  const placedByRole = new Map<LineupRole, string[]>();

  const seasonCards = new Map<string, LineupCandidate>();
  for (const candidate of options?.overall ?? []) seasonCards.set(playerKey(candidate), candidate);
  const seasonCard = (candidate: LineupCandidate) => seasonCards.get(playerKey(candidate)) ?? candidate;

  for (const pool of pools) {
    const cards = pool.map(seasonCard);
    for (const entry of scoredCandidates(cards, minRating)) {
      const key = playerKey(entry.candidate);
      const current = scoredById.get(key);
      // Avec `overall`, les deux fiches sont la même : la saison arbitre.
      if (!current || entry.candidate.summary.average > current.candidate.summary.average) {
        scoredById.set(key, entry);
      }
    }
    for (const slot of buildXi(cards, { minRating })) {
      const key = slot.player ? playerKey(slot.player) : null;
      if (!key) continue;
      const placed = placedByRole.get(slot.role) ?? [];
      if (!placed.includes(key)) placed.push(key);
      placedByRole.set(slot.role, placed);
    }
  }

  // Une seule place par player, même s'il figure dans plusieurs onzes.
  const chosen = new Set<string>();
  const occupants: (ScoredCandidate | null)[] = slots.map(() => null);
  const place = (index: number, entry: ScoredCandidate): void => {
    occupants[index] = entry;
    slots[index].player = toPlayer(entry.candidate);
    chosen.add(playerKey(entry.candidate));
  };
  const release = (index: number): void => {
    const entry = occupants[index];
    occupants[index] = null;
    slots[index].player = null;
    if (entry) chosen.delete(playerKey(entry.candidate));
  };

  for (const role of PICK_ORDER) {
    const line = (placedByRole.get(role) ?? [])
      .filter((key) => !chosen.has(key))
      .map((key) => scoredById.get(key))
      .filter((entry): entry is ScoredCandidate => Boolean(entry))
      .sort((left, right) =>
        roleScoreOf(right, role) - roleScoreOf(left, role)
        || right.candidate.summary.average - left.candidate.summary.average
        || left.candidate.code.localeCompare(right.candidate.code));
    const targets = slots
      .map((slot, index) => ({ slot, index }))
      .filter(({ slot }) => slot.role === role);
    line.slice(0, targets.length).forEach((entry, position) => place(targets[position].index, entry));
  }

  // Un poste resté libre accepte le meilleur profil encore disponible : un onze
  // à dix se lit moins bien qu'une place comblée, et la carte annonce 11/11.
  const spare = scoredCandidates(options?.overall ?? [], minRating)
    .filter((entry) => !chosen.has(playerKey(entry.candidate)));
  for (const role of PICK_ORDER) {
    for (const strict of [true, false]) {
      const free = slots
        .map((slot, index) => ({ slot, index }))
        .filter(({ slot, index }) => slot.role === role && !occupants[index]);
      for (const { index } of free) {
        const position = spare.findIndex((entry) => !chosen.has(playerKey(entry.candidate))
          && (!strict || entry.bestRole === role));
        if (position < 0) continue;
        const [pick] = spare.splice(position, 1);
        place(index, pick);
      }
    }
  }

  // Un joueur retenu par le onze de son championnat mais battu sur sa ligne
  // prend le poste où il dépasse le titulaire, plutôt que de cirer le banc.
  displaceBench(
    slots,
    occupants,
    Array.from(scoredById.values()).sort((left, right) => right.bestScore - left.bestScore),
    (entry) => !chosen.has(playerKey(entry.candidate)),
    place,
    release,
  );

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
    .filter((entry) => !taken.has(playerKey(entry.candidate)));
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

  // Une seule place de gardien : le meilleur gardien restant. Les autres gardiens
  // restent visibles comme options de champ, à leur meilleur poste de champ —
  // sinon un joueur très défensif disparaît du banc alors qu'il est bien noté.
  const picked = available
    .filter((entry) => entry !== keeper)
    .sort(byStrength)
    .slice(0, keeper ? BENCH_SIZE - 1 : BENCH_SIZE);
  if (keeper) picked.push(keeper);
  picked.sort(byStrength);

  picked.forEach((entry, index) => {
    const role = entry === keeper ? 'GK' : outfieldRole(entry.candidate.summary);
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

/** Écart minimal pour qu'un remplaçant déloge un titulaire : en dessous, c'est du bruit. */
const DISPLACE_MARGIN = 0.01;

/**
 * Un joueur du banc prend la place du titulaire le plus faible d'un poste dès
 * qu'il y fait mieux. Chaque échange augmente le score du onze et sort un joueur
 * définitivement : la boucle s'arrête d'elle-même, et le budget la borne.
 */
function displaceBench(
  slots: LineupSlot[],
  occupants: (ScoredCandidate | null)[],
  bench: ScoredCandidate[],
  available: (entry: ScoredCandidate) => boolean,
  place: (index: number, entry: ScoredCandidate) => void,
  release: (index: number) => void,
): void {
  const settled = new Set<string>();
  let budget = slots.length * 4;
  while (budget > 0) {
    let swapped = false;
    for (const entry of bench) {
      const key = playerKey(entry.candidate);
      if (settled.has(key) || !available(entry)) continue;
      // Le gardien reste un monde à part : personne ne déloge l'unique gardien.
      // Un profil très défensif, lui, peut prendre une place de champ.
      let target: { index: number; gain: number } | null = null;
      for (let index = 0; index < slots.length; index += 1) {
        const current = occupants[index];
        if (!current || slots[index].role === 'GK') continue;
        const currentKey = playerKey(current.candidate);
        if (currentKey === key || settled.has(currentKey)) continue;
        const gain = roleScoreOf(entry, slots[index].role) - roleScoreOf(current, slots[index].role);
        if (gain > DISPLACE_MARGIN && (!target || gain > target.gain)) target = { index, gain };
      }
      if (!target) continue;
      const displaced = occupants[target.index] as ScoredCandidate;
      release(target.index);
      place(target.index, entry);
      settled.add(playerKey(displaced.candidate));
      budget -= 1;
      swapped = true;
      break;
    }
    if (!swapped) break;
  }
}

/**
 * Appariement stable joueur → poste.
 *
 * Chaque joueur propose son meilleur poste ; un poste garde les meilleurs
 * prétendants selon le score du poste. Un joueur écarté propose alors son poste
 * suivant, et un joueur délogé repart dans la file. À la fin, aucun joueur ne
 * peut revendiquer un poste tenu par un concurrent moins bien noté : c'est la
 * règle « meilleur poste, sauf concurrent plus fort ».
 */
function assignByPreference(
  slots: LineupSlot[],
  scored: ScoredCandidate[],
): (ScoredCandidate | null)[] {
  const capacity: Record<LineupRole, number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  for (const slot of slots) capacity[slot.role] += 1;

  const held: Record<LineupRole, ScoredCandidate[]> = { GK: [], DEF: [], MID: [], ATT: [] };
  const nextChoice = new Map<string, number>();
  const queue = scored.slice().sort((left, right) =>
    right.candidate.summary.average - left.candidate.summary.average
    || right.bestScore - left.bestScore
    || left.candidate.code.localeCompare(right.candidate.code));

  while (queue.length > 0) {
    const entry = queue.shift() as ScoredCandidate;
    const key = playerKey(entry.candidate);
    const preferences = entry.scores.slice().sort((left, right) => right.score - left.score);
    let choice = nextChoice.get(key) ?? 0;
    while (choice < preferences.length) {
      const role = preferences[choice].role;
      choice += 1;
      if (capacity[role] <= 0) continue;
      const list = held[role];
      if (list.length < capacity[role]) {
        list.push(entry);
        break;
      }
      let worstIndex = 0;
      for (let index = 1; index < list.length; index += 1) {
        if (prefers(list[worstIndex], list[index], role)) worstIndex = index;
      }
      if (prefers(entry, list[worstIndex], role)) {
        const displaced = list[worstIndex];
        list[worstIndex] = entry;
        queue.push(displaced);
        break;
      }
    }
    nextChoice.set(key, choice);
  }

  const occupants: (ScoredCandidate | null)[] = slots.map(() => null);
  for (const role of PICK_ORDER) {
    const ordered = held[role].slice().sort((left, right) => {
      if (prefers(left, right, role)) return -1;
      if (prefers(right, left, role)) return 1;
      return 0;
    });
    const indexes = slots
      .map((slot, index) => ({ slot, index }))
      .filter(({ slot }) => slot.role === role)
      .map(({ index }) => index);
    ordered.forEach((entry, position) => {
      occupants[indexes[position]] = entry;
      slots[indexes[position]].player = toPlayer(entry.candidate);
    });
  }
  return occupants;
}

/** Tolérance d'égalité : deux scores de poste calculés en flottants ne diffèrent pas au hasard. */
const SCORE_EPSILON = 1e-6;

/** Préférence d'un poste : score, puis spécialiste du poste, puis note, puis code. */
function prefers(left: ScoredCandidate, right: ScoredCandidate, role: LineupRole): boolean {
  const delta = roleScoreOf(left, role) - roleScoreOf(right, role);
  if (Math.abs(delta) > SCORE_EPSILON) return delta > 0;
  const leftNative = left.bestRole === role ? 1 : 0;
  const rightNative = right.bestRole === role ? 1 : 0;
  if (leftNative !== rightNative) return leftNative > rightNative;
  if (left.candidate.summary.average !== right.candidate.summary.average) {
    return left.candidate.summary.average > right.candidate.summary.average;
  }
  return left.candidate.code.localeCompare(right.candidate.code) < 0;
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
