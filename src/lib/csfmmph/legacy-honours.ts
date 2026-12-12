export type LegacyHonour = {
  id: string;
  member_id: string;
  championship_id: string;
  titles_count: number;
  period_label: string | null;
  note: string | null;
  trophy: { code: string | null; name: string | null; category: string | null } | null;
  championship: { name: string | null; slug: string | null } | null;
};

/** Nombre de titres de champion, titres historiques compris. */
export function countLegacyTitles(honours: Pick<LegacyHonour, 'titles_count' | 'trophy'>[]): number {
  return honours.reduce(
    (total, honour) => (honour.trophy?.category === 'title' ? total + Number(honour.titles_count ?? 0) : total),
    0,
  );
}

/** Titres et places de finaliste cumulés, titres historiques compris. */
export function countLegacyFinals(honours: Pick<LegacyHonour, 'titles_count' | 'trophy'>[]): number {
  return honours.reduce((total, honour) => {
    const category = honour.trophy?.category;
    return category === 'title' || category === 'runner_up' ? total + Number(honour.titles_count ?? 0) : total;
  }, 0);
}

export function legacyHonourTitle(honour: Pick<LegacyHonour, 'titles_count' | 'trophy'>): string {
  const name = honour.trophy?.name ?? 'Distinction';
  const count = Number(honour.titles_count ?? 1);
  return count > 1 ? `${name} ×${count}` : name;
}

export function legacyHonourMeta(honour: Pick<LegacyHonour, 'period_label' | 'note'>): string | undefined {
  const parts = [honour.period_label, honour.note].map((value) => value?.trim()).filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/** Titres historiques regroupés par championnat, les plus fournis d'abord. */
export function groupLegacyHonours(honours: LegacyHonour[]) {
  const groups = new Map<string, { championshipId: string; name: string; slug: string | null; honours: LegacyHonour[]; total: number }>();
  for (const honour of honours) {
    const key = honour.championship_id;
    const current = groups.get(key) ?? {
      championshipId: key,
      name: honour.championship?.name ?? 'Championnat',
      slug: honour.championship?.slug ?? null,
      honours: [],
      total: 0,
    };
    current.honours.push(honour);
    current.total += Number(honour.titles_count ?? 0);
    groups.set(key, current);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      honours: [...group.honours].sort((a, b) => Number(b.titles_count ?? 0) - Number(a.titles_count ?? 0)),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
