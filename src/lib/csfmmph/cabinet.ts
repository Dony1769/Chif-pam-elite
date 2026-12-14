import type { LegacyHonour } from './legacy-honours';

export type CabinetAward = {
  id: string;
  awarded_at: string | null;
  trophy: { code: string | null; name: string | null; category: string | null } | null;
  season: { label: string | null } | null;
  championship: { name: string | null; slug: string | null; kind: string | null } | null;
};

export type CabinetDistinction = {
  name: string;
  count: number;
  historic: boolean;
};

export type CabinetEntry = {
  key: string;
  championship: { name: string; slug: string | null; kind: string | null };
  /** Titres de champion uniquement. */
  titles: number;
  /** Toutes distinctions confondues. */
  honours: number;
  distinctions: CabinetDistinction[];
  periods: string[];
  seasons: string[];
};

function pushUnique(list: string[], value: string | null | undefined) {
  const trimmed = (value ?? '').trim();
  if (trimmed && !list.includes(trimmed)) list.push(trimmed);
}

/**
 * Regroupe les titres historiques et les trophées officiels par championnat :
 * une vitrine par compétition, avec son trophée, ses distinctions et ses
 * repères (saisons officielles, période historique).
 */
export function buildCabinet(legacy: LegacyHonour[], awards: CabinetAward[]): CabinetEntry[] {
  const entries = new Map<string, CabinetEntry>();

  const entryFor = (championship: CabinetEntry['championship']): CabinetEntry => {
    const key = (championship.slug ?? championship.name).trim().toLowerCase();
    const existing = entries.get(key);
    if (existing) return existing;
    const created: CabinetEntry = {
      key,
      championship,
      titles: 0,
      honours: 0,
      distinctions: [],
      periods: [],
      seasons: [],
    };
    entries.set(key, created);
    return created;
  };

  const addDistinction = (entry: CabinetEntry, name: string, count: number, historic: boolean) => {
    if (count <= 0) return;
    const found = entry.distinctions.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (found) {
      found.count += count;
      found.historic = found.historic || historic;
    } else {
      entry.distinctions.push({ name, count, historic });
    }
    entry.honours += count;
  };

  for (const honour of legacy) {
    const entry = entryFor({
      name: honour.championship?.name ?? 'Championnat',
      slug: honour.championship?.slug ?? null,
      kind: honour.championship?.kind ?? null,
    });
    const count = Number(honour.titles_count ?? 1);
    addDistinction(entry, honour.trophy?.name ?? 'Distinction', count, true);
    if (honour.trophy?.category === 'title') entry.titles += count;
    pushUnique(entry.periods, honour.period_label);
  }

  for (const award of awards) {
    const entry = entryFor({
      name: award.championship?.name ?? 'Championnat',
      slug: award.championship?.slug ?? null,
      kind: award.championship?.kind ?? null,
    });
    addDistinction(entry, award.trophy?.name ?? 'Distinction', 1, false);
    if (award.trophy?.category === 'title') entry.titles += 1;
    pushUnique(entry.seasons, award.season?.label);
  }

  return [...entries.values()].sort((left, right) => {
    if (right.titles !== left.titles) return right.titles - left.titles;
    if (right.honours !== left.honours) return right.honours - left.honours;
    return left.championship.name.localeCompare(right.championship.name, 'fr');
  });
}
