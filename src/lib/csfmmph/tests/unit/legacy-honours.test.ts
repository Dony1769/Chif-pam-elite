import { countLegacyFinals, countLegacyTitles, groupLegacyHonours, type LegacyHonour } from '../../legacy-honours';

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

  it('ignore les distinctions qui ne sont pas des titres', () => {
    const rows = [
      honour({ trophy: { code: 'third_place', name: 'Troisième place', category: 'third_place' }, titles_count: 5 }),
      honour({ id: 'h2', trophy: { code: 'revelation', name: 'Révélation', category: 'revelation' }, titles_count: 1 }),
    ];
    expect(countLegacyTitles(rows)).toBe(0);
  });

  it('compte les finales comme les titres et les places de vice-champion', () => {
    const rows = [
      honour({ titles_count: 2 }),
      honour({ id: 'h2', trophy: { code: 'runner_up', name: 'Vice-champion', category: 'runner_up' }, titles_count: 1 }),
      honour({ id: 'h3', trophy: { code: 'third_place', name: 'Troisième place', category: 'third_place' }, titles_count: 5 }),
    ];
    expect(countLegacyFinals(rows)).toBe(3);
  });
});

describe('groupement du palmarès par championnat', () => {
  it('regroupe les distinctions du même championnat sur une ligne', () => {
    const rows = [
      honour({ id: 'a', titles_count: 2 }),
      honour({ id: 'b', trophy: { code: 'top_scorer', name: 'Meilleur buteur', category: 'top_scorer' } }),
    ];
    const groups = groupLegacyHonours(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0].honours.map((row) => row.id)).toEqual(['a', 'b']);
  });

  it('garde une ligne par championnat', () => {
    const rows = [
      honour({ id: 'a' }),
      honour({ id: 'b', championship_id: 'c2', championship: { name: 'Ligue des Champions', slug: 'ldc' } }),
    ];
    expect(groupLegacyHonours(rows).map((group) => group.championshipId)).toEqual(['c1', 'c2']);
  });

  it('sépare les membres quand la page affiche plusieurs joueurs', () => {
    const rows = [honour({ id: 'a', member_id: 'm1' }), honour({ id: 'b', member_id: 'm2' })];
    expect(groupLegacyHonours(rows, true)).toHaveLength(2);
    expect(groupLegacyHonours(rows, false)).toHaveLength(1);
  });

  it('conserve l’ordre d’apparition', () => {
    const rows = [
      honour({ id: 'a', championship_id: 'c2', championship: { name: 'Ligue des Champions', slug: 'ldc' } }),
      honour({ id: 'b', championship_id: 'c1' }),
      honour({ id: 'c', championship_id: 'c2', championship: { name: 'Ligue des Champions', slug: 'ldc' } }),
    ];
    expect(groupLegacyHonours(rows).map((group) => group.championshipId)).toEqual(['c2', 'c1']);
  });
});
