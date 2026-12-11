import type { FixtureDraft } from './types';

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

export function groupStage(ids: string[], groups: number, doubleRound: boolean): FixtureDraft[] {
  if (groups < 2) throw new Error('Au moins deux groupes sont requis.');
  if (ids.length < groups * 2) throw new Error('Au moins deux participants par groupe sont requis.');

  const buckets: string[][] = Array.from({ length: groups }, () => []);
  ids.forEach((id, index) => {
    const row = Math.floor(index / groups);
    const column = row % 2 === 0 ? index % groups : groups - 1 - (index % groups);
    buckets[column].push(id);
  });

  return buckets.flatMap((bucket, index) =>
    roundRobin(bucket, doubleRound, 'group', `Groupe ${String.fromCharCode(65 + index)}`),
  );
}

const ROUND_LABELS: Record<number, string> = {
  1: 'Finale',
  2: 'Demi-finales',
  4: 'Quarts de finale',
  8: 'Huitièmes de finale',
  16: 'Seizièmes de finale',
};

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

type GroupRow = {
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

function compareGroupRows(a: GroupRow, b: GroupRow): number {
  return b.points - a.points
    || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst)
    || b.goalsFor - a.goalsFor
    || b.wins - a.wins
    || a.id.localeCompare(b.id);
}

export function groupKnockoutFixtures(
  results: GroupResultInput[],
  qualifiersPerGroup: number,
  points = { win: 3, draw: 1, loss: 0 },
): FixtureDraft[] {
  if (results.length === 0) throw new Error('Aucun résultat de groupe validé.');
  if (qualifiersPerGroup < 1) throw new Error('Nombre de qualifiés invalide.');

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

  const groups = [...new Set(results.map((result) => result.group_name))].sort();
  const qualified: Array<{ id: string; group: string; position: number }> = [];

  for (const group of groups) {
    const rows = [...table.values()].filter((entry) => entry.group === group).sort(compareGroupRows);
    if (rows.length < qualifiersPerGroup) {
      throw new Error(`Groupe ${group} incomplet pour déterminer les qualifiés.`);
    }
    rows.slice(0, qualifiersPerGroup).forEach((entry, position) => {
      qualified.push({ id: entry.id, group, position });
    });
  }

  const size = qualified.length;
  if (size < 2) throw new Error('Au moins deux qualifiés sont requis.');
  if ((size & (size - 1)) !== 0) {
    throw new Error('Le nombre de qualifiés doit être une puissance de 2 (4, 8, 16…).');
  }

  // Croisement : un premier de groupe évite autant que possible un qualifié
  // issu du même groupe. Les autres qualifiés complètent le tableau.
  const pairs: Array<[string, string]> = [];
  const firsts = qualified
    .filter((entry) => entry.position === 0)
    .sort((a, b) => a.group.localeCompare(b.group));
  const others = qualified
    .filter((entry) => entry.position > 0)
    .sort((a, b) => a.position - b.position || a.group.localeCompare(b.group));

  if (firsts.length === qualified.length) {
    const ordered = [...qualified].sort((a, b) => a.group.localeCompare(b.group));
    while (ordered.length > 0) {
      const first = ordered.shift();
      const second = ordered.shift();
      if (first && second) pairs.push([first.id, second.id]);
      else if (first) pairs.push([first.id, '__BYE__']);
    }
  } else {
    for (const seed of firsts) {
      let opponentIndex = others.findIndex((entry) => entry.group !== seed.group);
      if (opponentIndex < 0) opponentIndex = 0;
      const opponent = others.splice(opponentIndex, 1)[0];
      pairs.push([seed.id, opponent ? opponent.id : '__BYE__']);
    }
    while (others.length > 0) {
      const first = others.shift();
      const second = others.shift();
      if (first && second) pairs.push([first.id, second.id]);
      else if (first) pairs.push([first.id, '__BYE__']);
    }
  }

  const fixtures: FixtureDraft[] = [];
  const firstBase = size / 2;
  pairs.slice(0, firstBase).forEach(([home, away], index) => {
    if (home === '__BYE__' || away === '__BYE__') {
      const winner = home === '__BYE__' ? away : home;
      const parent = Math.floor((firstBase + index) / 2);
      const side = (firstBase + index) % 2 === 0 ? 'home' : 'away';
      fixtures.push({
        stage: 'knockout',
        round_label: ROUND_LABELS[firstBase] ?? 'Tour 1',
        matchday: null,
        group_name: null,
        bracket_slot: firstBase + index,
        leg: 1,
        home_participation_id: side === 'home' ? winner : null,
        away_participation_id: side === 'away' ? winner : null,
      });
      void parent;
    } else {
      fixtures.push({
        stage: 'knockout',
        round_label: ROUND_LABELS[firstBase] ?? 'Tour 1',
        matchday: null,
        group_name: null,
        bracket_slot: firstBase + index,
        leg: 1,
        home_participation_id: home,
        away_participation_id: away,
      });
    }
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

  return fixtures;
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
      return groupStage(ids, Number(settings.groups ?? 2), false);
    case 'groups_knockout':
      return groupStage(ids, Number(settings.groups ?? 2), false);
    default:
      throw new Error(`Format non pris en charge : ${kind}`);
  }
}
