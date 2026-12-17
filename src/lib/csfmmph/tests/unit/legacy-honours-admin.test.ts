import {
  buildHonourCards,
  filterHonourCards,
  honourTotals,
  nextTitlesCount,
  sortHonourCards,
  type AdminHonour,
} from '../../legacy-honours-admin';

function honour(overrides: Partial<AdminHonour> & { id: string; member_id: string; championship_id: string }): AdminHonour {
  return {
    titles_count: 1,
    period_label: null,
    note: null,
    trophy: { code: 'champion', name: 'Champion', category: 'title' },
    championship: { name: 'Ligue Haïtienne', slug: 'ligue-haitienne', kind: 'league' },
    member: { nickname: 'HUIKLOM', community_code: 'CSF-000003' },
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const rows: AdminHonour[] = [
  honour({ id: 'a', member_id: 'm1', championship_id: 'c1', titles_count: 2, period_label: '2019-2021' }),
  honour({
    id: 'b',
    member_id: 'm1',
    championship_id: 'c1',
    trophy: { code: 'mvp', name: 'MVP', category: 'individual' },
  }),
  honour({
    id: 'c',
    member_id: 'm1',
    championship_id: 'c2',
    championship: { name: 'Coupe du Monde', slug: 'coupe-du-monde', kind: 'cup' },
    period_label: '2018',
    created_at: '2026-02-01T00:00:00.000Z',
  }),
  honour({
    id: 'd',
    member_id: 'm2',
    championship_id: 'c2',
    championship: { name: 'Coupe du Monde', slug: 'coupe-du-monde', kind: 'cup' },
    member: { nickname: 'IN_GOD_I_BELIEVE', community_code: 'CSF-000002' },
    period_label: '2022',
  }),
];

describe('fiches du palmarès historique', () => {
  it('regroupe par player puis par championnat', () => {
    const cards = buildHonourCards(rows);
    expect(cards.map((card) => card.memberId)).toEqual(['m1', 'm2']);
    const [first] = cards;
    expect(first.titles).toBe(4);
    expect(first.distinctions).toBe(3);
    expect(first.championships).toBe(2);
    expect(first.groups.map((group) => group.championshipId)).toEqual(['c2', 'c1']);
    expect(first.latestAt).toBe('2026-02-01T00:00:00.000Z');
    expect(first.missingPeriod).toBe(1);
  });

  it('compte les titres sans période', () => {
    const [, second] = buildHonourCards(rows);
    expect(second.missingPeriod).toBe(0);
    expect(second.titles).toBe(1);
  });

  it('cherche sans tenir compte des accents ni de la casse', () => {
    const cards = buildHonourCards(rows);
    expect(filterHonourCards(cards, { query: 'haïtienne' })).toHaveLength(1);
    expect(filterHonourCards(cards, { query: 'HAITIENNE' })).toHaveLength(1);
    expect(filterHonourCards(cards, { query: 'csf-000002' })).toHaveLength(1);
    expect(filterHonourCards(cards, { query: 'mvp' })).toHaveLength(1);
    expect(filterHonourCards(cards, { query: 'introuvable' })).toHaveLength(0);
  });

  it('restreint la fiche au championnat filtré', () => {
    const [card] = filterHonourCards(buildHonourCards(rows), { championshipId: 'c2' });
    expect(card.memberId).toBe('m1');
    expect(card.groups).toHaveLength(1);
    expect(card.titles).toBe(1);
    expect(card.championships).toBe(1);
  });

  it('filtre les totaux multiples et les périodes manquantes', () => {
    const cards = buildHonourCards(rows);
    expect(filterHonourCards(cards, { filter: 'multi' }).map((card) => card.memberId)).toEqual(['m1']);
    expect(filterHonourCards(cards, { filter: 'no-period' }).map((card) => card.memberId)).toEqual(['m1']);
  });

  it('trie par nom, par titres et par dernier ajout', () => {
    const cards = buildHonourCards(rows);
    expect(sortHonourCards(cards, 'name-asc').map((card) => card.name)).toEqual(['HUIKLOM', 'IN_GOD_I_BELIEVE']);
    expect(sortHonourCards(cards, 'titles-desc').map((card) => card.memberId)).toEqual(['m1', 'm2']);
    expect(sortHonourCards(cards, 'recent').map((card) => card.memberId)).toEqual(['m1', 'm2']);
  });

  it('résume les chiffres de la communauté', () => {
    expect(honourTotals(buildHonourCards(rows))).toEqual({
      titles: 5,
      players: 2,
      championships: 2,
      missingPeriod: 1,
    });
  });
});

describe('total annoncé avant enregistrement', () => {
  it('additionne en mode « Ajouter »', () => {
    expect(nextTitlesCount(2, 1, 'add')).toBe(3);
    expect(nextTitlesCount(0, 4, 'add')).toBe(4);
  });

  it('remplace en mode « Définir le total »', () => {
    expect(nextTitlesCount(5, 2, 'set')).toBe(2);
  });

  it('borne le total entre 1 et 99', () => {
    expect(nextTitlesCount(99, 5, 'add')).toBe(99);
    expect(nextTitlesCount(3, 0, 'set')).toBe(1);
  });
});
