import {
  emptyHonours,
  glyphForHonour,
  honourChips,
  honourValueLabel,
  honoursBonus,
  honoursHeadline,
  honoursScore,
  sortHonourItems,
  type HonourItem,
  type HonoursSummary,
} from '../../honours';

const summary = (overrides: Partial<HonoursSummary> = {}): HonoursSummary => ({
  ...emptyHonours('m1'),
  ...overrides,
});

const item = (overrides: Partial<HonourItem> = {}): HonourItem => ({
  code: 'golden_boot',
  name: 'Soulier d’Or',
  category: 'top_scorer',
  value: 6,
  details: { matches: 4, goalsAgainst: 1, perMatch: 0.25 },
  championship: null,
  ...overrides,
});

describe('distinctions d’édition', () => {
  it('part de zéro', () => {
    expect(honoursBonus(emptyHonours())).toBe(0);
    expect(honourChips(emptyHonours())).toEqual([]);
    expect(honoursHeadline(emptyHonours())).toBe('Aucune distinction');
  });

  it('bonifie d’abord le Soulier d’Or puis la meilleure défense', () => {
    expect(honoursBonus(summary({ goldenBoots: 1 }))).toBe(0.35);
    expect(honoursBonus(summary({ bestDefences: 1 }))).toBe(0.25);
    expect(honoursBonus(summary({ goldenBoots: 1, bestDefences: 1, titles: 1 }))).toBe(0.75);
  });

  it('note le palmarès sur 100, Soulier d’Or en tête', () => {
    expect(honoursScore(summary({ goldenBoots: 1 }))).toBe(30);
    expect(honoursScore(summary({ bestDefences: 1 }))).toBe(20);
    expect(honoursScore(summary({ titles: 1, cups: 1 }))).toBe(18);
    expect(honoursScore(summary({ goldenBoots: 4 }))).toBe(100);
  });

  it('plafonne le bonus pour que les notes restent le premier critère', () => {
    expect(honoursBonus(summary({ goldenBoots: 20 }))).toBe(1.5);
  });

  it('affiche les pièces les plus rares d’abord et ignore les zéros', () => {
    const chips = honourChips(summary({
      titles: 2,
      leagueTopScorers: 1,
      bestDefences: 1,
      goldenBoots: 1,
    }));
    expect(chips.map((chip) => chip.code)).toEqual([
      'golden_boot',
      'best_defence_global',
      'top_scorer',
      'champion',
    ]);
    expect(chips.every((chip) => chip.count > 0)).toBe(true);
  });

  it('résume les trois premières distinctions', () => {
    expect(honoursHeadline(summary({ goldenBoots: 1, titles: 2 }))).toBe('1 Soulier d’Or · 2 Titres');
  });
});

describe('icônes de distinction', () => {
  it('suit le code quand il existe', () => {
    expect(glyphForHonour({ code: 'golden_boot' })).toBe('boot');
    expect(glyphForHonour({ code: 'best_defence_global' })).toBe('shield');
    expect(glyphForHonour({ code: 'champion' })).toBe('crown');
    expect(glyphForHonour({ code: 'ballon_dor' })).toBe('ball');
  });

  it('retombe sur le nom pour les titres historiques', () => {
    expect(glyphForHonour({ name: 'Soulier d’Or' })).toBe('boot');
    expect(glyphForHonour({ name: 'Meilleure défense' })).toBe('shield');
    expect(glyphForHonour({ name: 'Coupe du Monde CSFMMPH' })).toBe('globe');
    expect(glyphForHonour({ name: 'Distinction inconnue' })).toBe('trophy');
  });
});

describe('détail chiffré', () => {
  it('affiche les buts et les matchs du Soulier d’Or', () => {
    expect(honourValueLabel(item())).toBe('6 buts · 4 matchs');
  });

  it('rappelle le nombre de compétitions quand le total en couvre plusieurs', () => {
    expect(honourValueLabel(item({ details: { matches: 8, competitions: 3 } }))).toBe(
      '6 buts · 8 matchs · 3 compétitions',
    );
  });

  it('affiche les buts encaissés par match de la meilleure défense', () => {
    expect(honourValueLabel(item({ code: 'best_defence_global', value: 1 }))).toBe('1 encaissés · 0,25/match');
  });

  it('ne force pas un détail là où il n’y en a pas', () => {
    expect(honourValueLabel(item({ code: 'champion', category: 'title', value: null }))).toBeNull();
  });
});

describe('ordre de la cérémonie', () => {
  it('place le Soulier d’Or avant les titres', () => {
    const sorted = sortHonourItems([
      item({ code: 'champion', name: 'Champion', category: 'title' }),
      item({ code: 'golden_boot', name: 'Soulier d’Or', category: 'top_scorer' }),
      item({ code: 'best_defence_global', name: 'Meilleure défense CSFMMPH', category: 'best_defense' }),
    ]);
    expect(sorted.map((entry) => entry.code)).toEqual(['golden_boot', 'best_defence_global', 'champion']);
  });

  it('place le Soulier d’Or CSFMMPH devant le meilleur buteur de ligue', () => {
    const sorted = sortHonourItems([
      item({ code: 'top_scorer', name: 'Meilleur buteur', category: 'top_scorer' }),
      item({ code: 'golden_boot', name: 'Soulier d’Or', category: 'top_scorer' }),
    ]);
    expect(sorted.map((entry) => entry.code)).toEqual(['golden_boot', 'top_scorer']);
  });
});
