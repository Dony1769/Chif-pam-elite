import type { FixtureDraft } from './types';
import { groupPhaseConfig, type FormatPlan } from './formats';

const BYE = '__BYE__';

export function roundRobin(
  ids: string[],
  doubleRound: boolean,
  stage: 'league' | 'group' = 'league',
  groupName: string | null = null,
  matchdayOffset = 0,
): FixtureDraft[] {
  if (ids.length < 2) throw new Error('Au moins deux participants sont requis.');

  const list = [...ids];
  if (list.length % 2 === 1) list.push(BYE);
  const n = list.length;
  const rounds = n - 1;
  const half = n / 2;
  let rotation = [...list];
  const fixtures: FixtureDraft[] = [];

  for (let round = 0; round < rounds; round += 1) {
    for (let i = 0; i < half; i += 1) {
      const home = rotation[i];
      const away = rotation[n - 1 - i];
      if (home === BYE || away === BYE) continue;
      fixtures.push({
        stage,
        round_label: `Journée ${round + 1}`,
        matchday: matchdayOffset + round + 1,
        group_name: groupName,
        bracket_slot: null,
        leg: 1,
        home_participation_id: home,
        away_participation_id: away,
      });
    }
    rotation = [rotation[0], rotation[n - 1], ...rotation.slice(1, n - 1)];
  }

  if (!doubleRound) return fixtures;

  const returnLeg = fixtures.map((fixture) => ({
    ...fixture,
    leg: 2,
    round_label: `${fixture.round_label} (retour)`,
    matchday: (fixture.matchday ?? 0) + rounds,
    home_participation_id: fixture.away_participation_id,
    away_participation_id: fixture.home_participation_id,
  }));

  return [...fixtures, ...returnLeg];
}

export type GroupBucket = { code: string; ids: string[] };

/**
 * Calendrier de groupes à partir d'une composition imposée. L'ordre des `ids`
 * fixe les têtes de série : le premier de chaque groupe reçoit les matchs dans
 * l'ordre de la rotation.
 */
export function groupStageFromBuckets(buckets: GroupBucket[], doubleRound: boolean): FixtureDraft[] {
  if (buckets.length < 2) throw new Error('Au moins deux groupes sont requis.');
  if (buckets.some((bucket) => bucket.ids.length < 2)) {
    throw new Error('Au moins deux participants par groupe sont requis.');
  }
  return buckets.flatMap((bucket) => roundRobin(bucket.ids, doubleRound, 'group', bucket.code));
}

export function groupStage(ids: string[], groups: number, doubleRound: boolean): FixtureDraft[] {
  if (groups < 2) throw new Error('Au moins deux groupes sont requis.');
  if (ids.length < groups * 2) throw new Error('Au moins deux participants par groupe sont requis.');

  const buckets: string[][] = Array.from({ length: groups }, () => []);
  ids.forEach((id, index) => {
    const row = Math.floor(index / groups);
    const column = row % 2 === 0 ? index % groups : groups - 1 - (index % groups);
    buckets[column].push(id);
  });

  return groupStageFromBuckets(
    buckets.map((ids, index) => ({ code: `Groupe ${String.fromCharCode(65 + index)}`, ids })),
    doubleRound,
  );
}

const ROUND_LABELS: Record<number, string> = {
  1: 'Finale',
  2: 'Demi-finales',
  4: 'Quarts de finale',
  8: 'Huitièmes de finale',
  16: 'Seizièmes de finale',
};

const ROUND_PATTERNS: Array<[RegExp, number]> = [
  [/^finale/i, 1],
  [/^demi/i, 2],
  [/^quarts/i, 3],
  [/^huiti/i, 4],
  [/^seizi/i, 5],
];

/** Numéro de tour d'un libellé : 1 = finale, 2 = demies, 3 = quarts, etc. */
export function roundNumberOf(label: string | null | undefined): number {
  if (!label) return 6;
  const match = ROUND_PATTERNS.find(([pattern]) => pattern.test(label));
  return match ? match[1] : 6;
}

/**
 * Ajoute la manche retour de chaque confrontation. La finale reste un match
 * unique : elle n'a jamais d'aller-retour.
 */
export function returnLegs(fixtures: FixtureDraft[]): FixtureDraft[] {
  const expanded: FixtureDraft[] = [];
  for (const fixture of fixtures) {
    const round = fixture.round_no ?? roundNumberOf(fixture.round_label);
    expanded.push({ ...fixture, round_no: round });
    if (round <= 1) continue;
    expanded.push({
      ...fixture,
      round_no: round,
      leg: 2,
      round_label: `${fixture.round_label} (retour)`,
      home_participation_id: fixture.away_participation_id,
      away_participation_id: fixture.home_participation_id,
    });
  }
  return expanded;
}

function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const length = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, length - seed]);
  }
  return order;
}

export function knockout(ids: string[], allowByes: boolean): FixtureDraft[] {
  if (ids.length < 2) throw new Error('Au moins deux participants sont requis.');

  const size = 2 ** Math.ceil(Math.log2(ids.length));
  if (size !== ids.length && !allowByes) {
    throw new Error('Nombre de participants incompatible avec le tableau : activez les exemptions.');
  }
  if (size > 32) throw new Error('32 participants maximum pour une élimination directe.');

  const order = seedOrder(size);
  const seeded = new Map<number, string | null>();
  order.forEach((seed, index) => seeded.set(index + 1, ids[seed - 1] ?? null));

  const rounds = Math.log2(size);
  const fixtures: FixtureDraft[] = [];
  const advanced = new Map<string, string>();

  // Disposition en tas : la finale occupe le slot 1, les demi-finales 2-3,
  // les quarts 4-7, etc. Le vainqueur du slot s alimente le slot floor(s / 2).
  const firstBase = size / 2;
  for (let index = 0; index < firstBase; index += 1) {
    const slot = firstBase + index;
    const home = seeded.get(index * 2 + 1) ?? null;
    const away = seeded.get(index * 2 + 2) ?? null;
    if (home && away) {
      fixtures.push({
        stage: 'knockout',
        round_label: ROUND_LABELS[firstBase] ?? 'Tour 1',
        matchday: null,
        group_name: null,
        bracket_slot: slot,
        leg: 1,
        home_participation_id: home,
        away_participation_id: away,
      });
    } else if (home || away) {
      const parent = Math.floor(slot / 2);
      const side = slot % 2 === 0 ? 'home' : 'away';
      advanced.set(`${parent}:${side}`, (home ?? away) as string);
    }
  }

  for (let round = 2; round <= rounds; round += 1) {
    const matches = size / 2 ** round;
    const base = matches;
    for (let index = 0; index < matches; index += 1) {
      const slot = base + index;
      fixtures.push({
        stage: 'knockout',
        round_label: ROUND_LABELS[matches] ?? `Tour ${round}`,
        matchday: null,
        group_name: null,
        bracket_slot: slot,
        leg: 1,
        home_participation_id: advanced.get(`${slot}:home`) ?? null,
        away_participation_id: advanced.get(`${slot}:away`) ?? null,
      });
    }
  }

  return fixtures;
}

export type GroupResultInput = {
  group_name: string;
  home_participation_id: string;
  away_participation_id: string;
  home_score: number;
  away_score: number;
};

export type GroupRow = {
  id: string;
  group: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
};

export type GroupTable = { group: string; rows: GroupRow[] };

type Points = { win: number; draw: number; loss: number };

function tableOf(results: GroupResultInput[], points: Points) {
  const table = new Map<string, GroupRow>();
  const row = (id: string, group: string): GroupRow => {
    const key = `${group}:${id}`;
    const existing = table.get(key);
    if (existing) return existing;
    const created: GroupRow = {
      id, group, played: 0, wins: 0, draws: 0, losses: 0,
      goalsFor: 0, goalsAgainst: 0, points: 0,
    };
    table.set(key, created);
    return created;
  };
  for (const result of results) {
    if (!result.home_participation_id || !result.away_participation_id) continue;
    const home = row(result.home_participation_id, result.group_name);
    const away = row(result.away_participation_id, result.group_name);
    home.played += 1;
    away.played += 1;
    home.goalsFor += result.home_score;
    home.goalsAgainst += result.away_score;
    away.goalsFor += result.away_score;
    away.goalsAgainst += result.home_score;
    if (result.home_score > result.away_score) {
      home.wins += 1;
      away.losses += 1;
      home.points += points.win;
      away.points += points.loss;
    } else if (result.home_score < result.away_score) {
      away.wins += 1;
      home.losses += 1;
      away.points += points.win;
      home.points += points.loss;
    } else {
      home.draws += 1;
      away.draws += 1;
      home.points += points.draw;
      away.points += points.draw;
    }
  }
  return table;
}

/** Bilan des confrontations directes entre les équipes à égalité de points. */
function headToHead(row: GroupRow, tied: Set<string>, results: GroupResultInput[], points: Points) {
  let pts = 0;
  let diff = 0;
  for (const result of results) {
    if (result.group_name !== row.group) continue;
    const home = result.home_participation_id;
    const away = result.away_participation_id;
    if (!home || !away || !tied.has(home) || !tied.has(away)) continue;
    if (home !== row.id && away !== row.id) continue;
    const own = home === row.id ? result.home_score : result.away_score;
    const other = home === row.id ? result.away_score : result.home_score;
    pts += own > other ? points.win : own === other ? points.draw : points.loss;
    diff += own - other;
  }
  return { pts, diff };
}

/**
 * Ordre officiel CSFMMPH : points, confrontation directe, différence de buts,
 * victoires, buts marqués, buts encaissés.
 */
function rankGroup(rows: GroupRow[], results: GroupResultInput[], points: Points): GroupRow[] {
  const ranked: GroupRow[] = [];
  const byPoints = [...rows].sort((a, b) => b.points - a.points);
  let index = 0;
  while (index < byPoints.length) {
    const value = byPoints[index].points;
    const tied = byPoints.filter((row) => row.points === value);
    index += tied.length;
    if (tied.length === 1) {
      ranked.push(tied[0]);
      continue;
    }
    const ids = new Set(tied.map((row) => row.id));
    const h2h = new Map(tied.map((row) => [row.id, headToHead(row, ids, results, points)]));
    tied.sort((a, b) => {
      const left = h2h.get(a.id)!;
      const right = h2h.get(b.id)!;
      return right.pts - left.pts
        || right.diff - left.diff
        || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
        || b.wins - a.wins
        || b.goalsFor - a.goalsFor
        || a.goalsAgainst - b.goalsAgainst
        || a.id.localeCompare(b.id);
    });
    ranked.push(...tied);
  }
  return ranked;
}

/** Tables de tous les groupes, dans l'ordre officiel de départage. */
export function groupTables(results: GroupResultInput[], points: Points = { win: 3, draw: 1, loss: 0 }): GroupTable[] {
  const table = tableOf(results, points);
  const groups = [...new Set(results.map((result) => result.group_name))].sort();
  return groups.map((group) => ({
    group,
    rows: rankGroup(
      [...table.values()].filter((entry) => entry.group === group),
      results,
      points,
    ),
  }));
}

/** Meilleurs troisièmes (ou N-ièmes) toutes poules confondues. */
export function bestPlacedAcrossGroups(
  results: GroupResultInput[],
  position: number,
  points: Points = { win: 3, draw: 1, loss: 0 },
): GroupRow[] {
  const candidates = groupTables(results, points)
    .map((table) => table.rows[position])
    .filter((row): row is GroupRow => Boolean(row));
  return candidates.sort((a, b) =>
    b.points - a.points
    || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
    || b.wins - a.wins
    || b.goalsFor - a.goalsFor
    || a.goalsAgainst - b.goalsAgainst
    || a.group.localeCompare(b.group));
}

/**
 * Tableau final issu des groupes : qualifiés directs de chaque poule puis
 * meilleurs troisièmes repêchés, croisés pour éviter un même groupe.
 */
export function groupKnockoutFixtures(
  results: GroupResultInput[],
  qualifiersPerGroup: number,
  points: Points = { win: 3, draw: 1, loss: 0 },
  bestThirds = 0,
  options: { twoLegged?: boolean } = {},
): FixtureDraft[] {
  if (results.length === 0) throw new Error('Aucun résultat de groupe validé.');
  if (qualifiersPerGroup < 1) throw new Error('Nombre de qualifiés invalide.');
  if (bestThirds < 0) throw new Error('Repêchage des troisièmes invalide.');

  const tables = groupTables(results, points);
  for (const table of tables) {
    if (table.rows.length < qualifiersPerGroup + (bestThirds > 0 ? 1 : 0)) {
      throw new Error(`Groupe ${table.group} incomplet pour déterminer les qualifiés.`);
    }
  }

  const qualified: Array<{ id: string; group: string; position: number; row: GroupRow }> = [];
  for (const table of tables) {
    table.rows.slice(0, qualifiersPerGroup).forEach((row, position) => {
      qualified.push({ id: row.id, group: table.group, position, row });
    });
  }
  if (bestThirds > 0) {
    const extra = bestPlacedAcrossGroups(results, qualifiersPerGroup, points).slice(0, bestThirds);
    if (extra.length < bestThirds) throw new Error('Pas assez de troisièmes pour le repêchage.');
    for (const row of extra) qualified.push({ id: row.id, group: row.group, position: qualifiersPerGroup, row });
  }

  const size = qualified.length;
  if (size < 2) throw new Error('Au moins deux qualifiés sont requis.');
  if ((size & (size - 1)) !== 0) {
    throw new Error('Le nombre de qualifiés doit être une puissance de 2 (4, 8, 16…).');
  }

  const strength = (entry: typeof qualified[number]) =>
    entry.position * 1000 - entry.row.points * 10 - (entry.row.goalsFor - entry.row.goalsAgainst);

  const winners = qualified.filter((entry) => entry.position === 0)
    .sort((a, b) => a.group.localeCompare(b.group));
  const others = qualified.filter((entry) => entry.position > 0)
    .sort((a, b) => strength(a) - strength(b));

  const pairs: Array<[string, string]> = [];
  const takeOpponent = (seed: typeof qualified[number]) => {
    let index = others.findIndex((entry) => entry.group !== seed.group);
    if (index < 0) index = 0;
    return others.splice(index, 1)[0];
  };
  for (const seed of winners) {
    const opponent = takeOpponent(seed);
    pairs.push([seed.id, opponent ? opponent.id : '__BYE__']);
  }
  while (others.length > 0) {
    const first = others.shift()!;
    const index = others.findIndex((entry) => entry.group !== first.group);
    const second = index >= 0 ? others.splice(index, 1)[0] : others.shift();
    pairs.push([first.id, second ? second.id : '__BYE__']);
  }

  const fixtures: FixtureDraft[] = [];
  const firstBase = size / 2;
  pairs.slice(0, firstBase).forEach(([home, away], index) => {
    const slot = firstBase + index;
    fixtures.push({
      stage: 'knockout',
      round_label: ROUND_LABELS[firstBase] ?? 'Tour 1',
      matchday: null,
      group_name: null,
      bracket_slot: slot,
      leg: 1,
      home_participation_id: home === '__BYE__' ? null : home,
      away_participation_id: away === '__BYE__' ? null : away,
    });
  });

  for (let round = 2; round <= Math.log2(size); round += 1) {
    const matches = size / 2 ** round;
    for (let index = 0; index < matches; index += 1) {
      fixtures.push({
        stage: 'knockout',
        round_label: ROUND_LABELS[matches] ?? `Tour ${round}`,
        matchday: null,
        group_name: null,
        bracket_slot: matches + index,
        leg: 1,
        home_participation_id: null,
        away_participation_id: null,
      });
    }
  }

  return options.twoLegged ? returnLegs(fixtures) : fixtures;
}

export function buildFixtures(
  kind: string,
  ids: string[],
  settings: Record<string, unknown>,
): FixtureDraft[] {
  switch (kind) {
    case 'league_single':
      return roundRobin(ids, false);
    case 'league_double':
      return roundRobin(ids, true);
    case 'knockout_single':
      return knockout(ids, Boolean(settings.allow_byes));
    case 'groups':
    case 'groups_knockout': {
      const config = groupPhaseConfig(settings as unknown as FormatPlan);
      return groupStage(ids, config.groups, config.doubleRound);
    }
    default:
      throw new Error(`Format non pris en charge : ${kind}`);
  }
}
