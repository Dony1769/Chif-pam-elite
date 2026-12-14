import { buildCabinet, type CabinetAward } from '../../cabinet';
import type { LegacyHonour } from '../../legacy-honours';
import { trophyDesign } from '../../championship-trophies';

const honour = (overrides: Partial<LegacyHonour> = {}): LegacyHonour => ({
  id: 'h1',
  member_id: 'm1',
  championship_id: 'c1',
  titles_count: 1,
  period_label: null,
  note: null,
  trophy: { code: 'champion', name: 'Champion', category: 'title' },
  championship: { name: 'Coupe du Monde CSFMMPH', slug: 'coupe-du-monde-csfmmph', kind: 'special' },
  ...overrides,
});

const award = (overrides: Partial<CabinetAward> = {}): CabinetAward => ({
  id: 'a1',
  awarded_at: '2026-06-01T00:00:00Z',
  trophy: { code: 'champion', name: 'Champion', category: 'title' },
  season: { label: '2026' },
  championship: { name: 'CSFMMPH Bundesliga', slug: 'csfmmph-bundesliga', kind: 'league' },
  ...overrides,
});

describe('vitrine du palmarès', () => {
  it('additionne les éditions d’un même titre au lieu de les remplacer', () => {
    const cabinet = buildCabinet([honour({ titles_count: 1 }), honour({ id: 'h2', titles_count: 1 })], []);
    expect(cabinet).toHaveLength(1);
    expect(cabinet[0].titles).toBe(2);
    expect(cabinet[0].distinctions).toEqual([{ name: 'Champion', count: 2, historic: true }]);
  });

  it('sépare les championnats et compte les distinctions', () => {
    const cabinet = buildCabinet(
      [honour({ titles_count: 2 })],
      [
        award({ id: 'a1' }),
        award({ id: 'a2', season: { label: '2025' } }),
        award({ id: 'a3', trophy: { code: 'top_scorer', name: 'Meilleur buteur', category: 'top_scorer' } }),
      ],
    );
    expect(cabinet.map((entry) => entry.key)).toEqual(['csfmmph-bundesliga', 'coupe-du-monde-csfmmph']);
    const bundesliga = cabinet[0];
    expect(bundesliga.titles).toBe(2);
    expect(bundesliga.honours).toBe(3);
    expect(bundesliga.seasons).toEqual(['2026', '2025']);
    expect(bundesliga.distinctions).toEqual([
      { name: 'Champion', count: 2, historic: false },
      { name: 'Meilleur buteur', count: 1, historic: false },
    ]);
  });

  it('marque comme historiques les titres saisis à la main', () => {
    const cabinet = buildCabinet([honour({ period_label: '2019-2022' })], [award({ championship: { name: 'Coupe du Monde CSFMMPH', slug: 'coupe-du-monde-csfmmph', kind: 'special' } })]);
    expect(cabinet).toHaveLength(1);
    expect(cabinet[0].distinctions[0].historic).toBe(true);
    expect(cabinet[0].periods).toEqual(['2019-2022']);
    expect(cabinet[0].seasons).toEqual(['2026']);
  });

  it('trie par titres puis par distinctions', () => {
    const cabinet = buildCabinet(
      [honour({ titles_count: 1 })],
      [award({ id: 'a1' }), award({ id: 'a2' }), award({ id: 'a3', season: { label: '2025' } })],
    );
    expect(cabinet[0].key).toBe('csfmmph-bundesliga');
  });
});

describe('trophées de championnat', () => {
  it('donne un trophée distinct aux compétitions majeures', () => {
    expect(trophyDesign({ slug: 'csfmmph-ligue-des-champions', kind: 'league' }).variant).toBe('champions');
    expect(trophyDesign({ slug: 'coupe-du-monde-csfmmph', kind: 'special' }).variant).toBe('world');
    expect(trophyDesign({ slug: 'supercoupe-csfmmph', kind: 'cup' }).variant).toBe('super');
    expect(trophyDesign({ slug: 'csfmmph-bundesliga', kind: 'league' }).variant).toBe('bowl');
    expect(trophyDesign({ slug: 'csfmmph-serie-a', kind: 'league' }).variant).toBe('shield');
    expect(trophyDesign({ slug: 'coupe-nouvel-an', kind: 'cup' }).variant).toBe('cup');
  });

  it('différencie les ligues par leur métal', () => {
    const metals = ['csfmmph-bundesliga', 'csfmmph-la-liga', 'csfmmph-ligue-1', 'csfmmph-serie-a'].map(
      (slug) => trophyDesign({ slug, kind: 'league' }).metal[1],
    );
    expect(new Set(metals).size).toBe(4);
  });

  it('retombe sur le format quand le championnat est inconnu', () => {
    expect(trophyDesign({ slug: 'championnat-inconnu', kind: 'cup' }).variant).toBe('cup');
    expect(trophyDesign({ slug: 'championnat-inconnu', kind: 'league' }).variant).toBe('shield');
    expect(trophyDesign({ name: 'Coupe du Monde des Nations', kind: 'cup' }).variant).toBe('world');
  });
});
