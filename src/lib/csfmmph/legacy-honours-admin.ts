import { groupLegacyHonours, type LegacyHonour, type LegacyHonourGroup } from './legacy-honours';
import { normalizeSearch } from './palmares-registry';

/**
 * Vue d'administration du palmarès historique : une carte par player, ses
 * championnats à l'intérieur. Un tableau d'une ligne par titre obligeait à
 * parcourir toute la liste pour retrouver un player ou supprimer un titre.
 */

export type AdminHonour = LegacyHonour & { created_at?: string | null };

export type HonourCard = {
  memberId: string;
  name: string;
  code: string | null;
  groups: LegacyHonourGroup[];
  honours: AdminHonour[];
  /** Somme des `titles_count` de toutes les distinctions du player. */
  titles: number;
  distinctions: number;
  championships: number;
  /** Date du dernier titre saisi, pour trier « derniers ajouts ». */
  latestAt: string | null;
  /** Titres dont la période n'est pas renseignée : à compléter. */
  missingPeriod: number;
};

export const LEGACY_ADMIN_FILTERS = [
  { key: 'all', label: 'Tous' },
  { key: 'multi', label: '≥ 2 titres' },
  { key: 'no-period', label: 'Sans période' },
] as const;

export type LegacyAdminFilter = (typeof LEGACY_ADMIN_FILTERS)[number]['key'];

export const LEGACY_ADMIN_SORTS = [
  { key: 'name-asc', label: 'Nom : A → Z' },
  { key: 'titles-desc', label: 'Titres : du plus au moins' },
  { key: 'recent', label: 'Derniers ajouts' },
] as const;

export type LegacyAdminSort = (typeof LEGACY_ADMIN_SORTS)[number]['key'];

const byName = (left: HonourCard, right: HonourCard) => left.name.localeCompare(right.name, 'fr');

/** Regroupe les titres par player, championnat par championnat. */
export function buildHonourCards(honours: AdminHonour[]): HonourCard[] {
  const cards = new Map<string, HonourCard>();

  for (const honour of honours) {
    const memberId = honour.member_id;
    const count = Number(honour.titles_count ?? 1);
    const card = cards.get(memberId) ?? {
      memberId,
      name: honour.member?.nickname ?? memberId,
      code: honour.member?.community_code ?? null,
      groups: [],
      honours: [],
      titles: 0,
      distinctions: 0,
      championships: 0,
      latestAt: null,
      missingPeriod: 0,
    };

    card.honours.push(honour);
    card.titles += count;
    card.distinctions += 1;
    if (!honour.period_label) card.missingPeriod += 1;
    const createdAt = honour.created_at ?? null;
    if (createdAt && (!card.latestAt || createdAt > card.latestAt)) card.latestAt = createdAt;
    cards.set(memberId, card);
  }

  for (const card of cards.values()) {
    card.groups = groupLegacyHonours(card.honours, true).sort((left, right) =>
      String(left.championship?.name ?? '').localeCompare(String(right.championship?.name ?? ''), 'fr'),
    );
    card.championships = card.groups.length;
  }

  return [...cards.values()];
}

export type HonourCardFilter = {
  query?: string;
  filter?: LegacyAdminFilter;
  championshipId?: string;
};

/**
 * Recherche (nom, code, championnat, distinction) et filtres. Un championnat
 * choisi restreint aussi le contenu de la carte : on voit qui l'a gagné, pas
 * les autres titres du même player.
 */
export function filterHonourCards(cards: HonourCard[], options: HonourCardFilter = {}): HonourCard[] {
  const term = normalizeSearch(options.query ?? '');
  const filter = options.filter ?? 'all';
  const championshipId = options.championshipId ?? '';

  return cards.flatMap((card) => {
    const groups = championshipId
      ? card.groups.filter((group) => group.championshipId === championshipId)
      : card.groups;
    if (groups.length === 0) return [];

    const honours = groups.flatMap((group) => group.honours as AdminHonour[]);
    const titles = honours.reduce((total, honour) => total + Number(honour.titles_count ?? 1), 0);
    const missingPeriod = honours.filter((honour) => !honour.period_label).length;

    if (filter === 'multi' && titles < 2) return [];
    if (filter === 'no-period' && missingPeriod === 0) return [];

    if (term) {
      const haystack = [
        card.name,
        card.code,
        ...groups.map((group) => group.championship?.name),
        ...honours.map((honour) => honour.trophy?.name),
      ]
        .filter(Boolean)
        .map((value) => normalizeSearch(String(value)));
      if (!haystack.some((value) => value.includes(term))) return [];
    }

    return [{ ...card, groups, honours, titles, distinctions: honours.length, championships: groups.length, missingPeriod }];
  });
}

export function sortHonourCards(cards: HonourCard[], sort: LegacyAdminSort = 'name-asc'): HonourCard[] {
  const sorted = [...cards];
  if (sort === 'titles-desc') {
    return sorted.sort((left, right) => right.titles - left.titles || byName(left, right));
  }
  if (sort === 'recent') {
    return sorted.sort((left, right) => {
      if (left.latestAt === right.latestAt) return byName(left, right);
      if (!left.latestAt) return 1;
      if (!right.latestAt) return -1;
      return right.latestAt.localeCompare(left.latestAt);
    });
  }
  return sorted.sort(byName);
}

export type HonourTotals = {
  titles: number;
  players: number;
  championships: number;
  missingPeriod: number;
};

/** Chiffres de tête : ce que la communauté possède, et ce qu'il reste à compléter. */
export function honourTotals(cards: HonourCard[]): HonourTotals {
  const championships = new Set<string>();
  let titles = 0;
  let missingPeriod = 0;
  for (const card of cards) {
    titles += card.titles;
    missingPeriod += card.missingPeriod;
    for (const group of card.groups) championships.add(group.championshipId);
  }
  return { titles, players: cards.length, championships: championships.size, missingPeriod };
}

/**
 * Total qu'aura un titre après l'opération, pour l'afficher avant d'enregistrer :
 * le mode « Ajouter » empile, le mode « Définir » corrige.
 */
export function nextTitlesCount(existing: number, amount: number, mode: 'add' | 'set'): number {
  if (mode === 'set') return Math.max(1, Math.min(99, Math.trunc(amount)));
  return Math.max(1, Math.min(99, Math.trunc(existing + amount)));
}
