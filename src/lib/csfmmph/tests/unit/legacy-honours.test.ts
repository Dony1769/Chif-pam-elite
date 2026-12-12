import {
  countLegacyFinals,
  countLegacyTitles,
  groupLegacyHonours,
  legacyHonourMeta,
  legacyHonourTitle,
  type LegacyHonour,
} from '../../legacy-honours';

const honour = (overrides: Partial<LegacyHonour> = {}): LegacyHonour => ({
  id: 'h1',
  member_id: 'm1',
  championship_id: 'c1',
  titles_count: 1,
  period_label: null,
  note: null,
  trophy: { code: 'champion', name: 'Champion', category: 'title' },
  championship: { name: 'CSFMMPH Serie A', slug: 'csfmmph-serie-a' },
  ...overrides,
});

describe('palmarès historique', () => {
  it('additionne les titres de champion', () => {
    const rows = [
      honour({ titles_count: 3 }),
      honour({ id: 'h2', championship_id: 'c2', titles_count: 1 }),
      honour({ id: 'h3', trophy: { code: 'top_scorer', name: 'Meilleur buteur', category: 'top_scorer' }, titles_count: 2 }),
    ];
    expect(countLegacyTitles(rows)).toBe(4);
  });

  it('compte les finales comme les titres et les places de vice-champion', () => {
    const rows = [
      honour({ titles_count: 2 }),
      honour({ id: 'h2', trophy: { code: 'runner_up', name: 'Vice-champion', category: 'runner_up' }, titles_count: 1 }),
      honour({ id: 'h3', trophy: { code: 'third_place', name: 'Troisième place', category: 'third_place' }, titles_count: 5 }),
    ];
    expect(countLegacyFinals(rows)).toBe(3);
  });

  it('affiche le nombre de titres seulement au-delà de un', () => {
    expect(legacyHonourTitle(honour())).toBe('Champion');
    expect(legacyHonourTitle(honour({ titles_count: 3 }))).toBe('Champion ×3');
  });

  it('compose la méta avec la période et la note', () => {
    expect(legacyHonourMeta(honour())).toBeUndefined();
    expect(legacyHonourMeta(honour({ period_label: '2019-2022', note: 'Édition fondatrice' })))
      .toBe('2019-2022 · Édition fondatrice');
  });

  it('regroupe par championnat, du plus fourni au moins fourni', () => {
    const groups = groupLegacyHonours([
      honour({ id: 'a', championship_id: 'c1', titles_count: 1 }),
      honour({ id: 'b', championship_id: 'c2', titles_count: 3 }),
      honour({ id: 'c', championship_id: 'c2', titles_count: 2, trophy: { code: 'runner_up', name: 'Vice-champion', category: 'runner_up' } }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].championshipId).toBe('c2');
    expect(groups[0].total).toBe(5);
    expect(groups[0].honours.map((row) => row.id)).toEqual(['b', 'c']);
    expect(groups[1].total).toBe(1);
  });
});
