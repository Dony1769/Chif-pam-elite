import { buildCabinet, type CabinetAward, type CabinetEntry } from './cabinet';
import type { LegacyHonour } from './legacy-honours';

export type RegistryMember = {
  nickname: string | null;
  community_code: string | null;
  avatar_path?: string | null;
};

export type RegistryAward = CabinetAward & {
  member_id: string;
  member: RegistryMember | null;
};

export type RegistryPlayer = {
  key: string;
  name: string;
  code: string | null;
  avatarPath: string | null;
  titles: number;
  honours: number;
  championships: CabinetEntry[];
  latestAt: string | null;
};

export const REGISTRY_SORTS = [
  { key: 'titles-desc', label: 'Titres : du plus au moins' },
  { key: 'titles-asc', label: 'Titres : du moins au plus' },
  { key: 'name-asc', label: 'Nom : A → Z' },
  { key: 'name-desc', label: 'Nom : Z → A' },
  { key: 'recent', label: 'Derniers décorés' },
] as const;

export type RegistrySort = (typeof REGISTRY_SORTS)[number]['key'];

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Un player = une seule carte, quel que soit le nombre de championnats où il a
 * gagné. Les titres historiques et les distinctions officielles sont fusionnés
 * par championnat pour éviter les lignes en doublon.
 */
export function buildRegistry(legacy: LegacyHonour[], awards: RegistryAward[]): RegistryPlayer[] {
  const players = new Map<
    string,
    {
      name: string;
      code: string | null;
      avatarPath: string | null;
      legacy: LegacyHonour[];
      awards: CabinetAward[];
      latestAt: string | null;
    }
  >();

  const playerFor = (key: string, member: RegistryMember | null, fallbackName: string | null) => {
    const existing = players.get(key);
    if (existing) {
      if (!existing.avatarPath && member?.avatar_path) existing.avatarPath = member.avatar_path;
      if (!existing.code && member?.community_code) existing.code = member.community_code;
      return existing;
    }
    const created = {
      name: member?.nickname ?? fallbackName ?? 'Player',
      code: member?.community_code ?? null,
      avatarPath: member?.avatar_path ?? null,
      legacy: [] as LegacyHonour[],
      awards: [] as CabinetAward[],
      latestAt: null as string | null,
    };
    players.set(key, created);
    return created;
  };

  for (const honour of legacy) {
    playerFor(honour.member_id, honour.member ?? null, null).legacy.push(honour);
  }

  for (const award of awards) {
    const entry = playerFor(award.member_id, award.member, null);
    entry.awards.push(award);
    if (award.awarded_at && (!entry.latestAt || award.awarded_at > entry.latestAt)) {
      entry.latestAt = award.awarded_at;
    }
  }

  return [...players.entries()]
    .map(([key, player]) => {
      const championships = buildCabinet(player.legacy, player.awards);
      return {
        key,
        name: player.name,
        code: player.code,
        avatarPath: player.avatarPath,
        titles: championships.reduce((total, entry) => total + entry.titles, 0),
        honours: championships.reduce((total, entry) => total + entry.honours, 0),
        championships,
        latestAt: player.latestAt,
      };
    })
    .sort((left, right) => right.titles - left.titles || left.name.localeCompare(right.name, 'fr'));
}

export function filterRegistry(players: RegistryPlayer[], query: string): RegistryPlayer[] {
  const needle = normalizeSearch(query);
  if (!needle) return players;
  return players.filter((player) => {
    const haystack = normalizeSearch(`${player.name} ${player.code ?? ''}`);
    return haystack.includes(needle);
  });
}

export function sortRegistry(players: RegistryPlayer[], sort: RegistrySort): RegistryPlayer[] {
  const byName = (left: RegistryPlayer, right: RegistryPlayer) => left.name.localeCompare(right.name, 'fr');
  const sorted = [...players];
  switch (sort) {
    case 'titles-asc':
      return sorted.sort((left, right) => left.titles - right.titles || right.honours - left.honours || byName(left, right));
    case 'name-asc':
      return sorted.sort(byName);
    case 'name-desc':
      return sorted.sort((left, right) => byName(right, left));
    case 'recent':
      return sorted.sort(
        (left, right) => (right.latestAt ?? '').localeCompare(left.latestAt ?? '') || right.titles - left.titles || byName(left, right),
      );
    default:
      return sorted.sort((left, right) => right.titles - left.titles || right.honours - left.honours || byName(left, right));
  }
}
