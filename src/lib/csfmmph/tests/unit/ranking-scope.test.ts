import { performanceWeight, RANKING_WEIGHT, rankingScopeLabel, rankingWeight } from '../../ranking-scope';
import { summarisePlayer, type RatedMatch } from '../../ratings';

const league = { name: 'CSFMMPH Premier league', slug: 'csfmmph-premier-league', kind: 'league', category: 'main' };

describe('périmètre du classement des notes', () => {
  it('donne le poids plein aux cinq ligues, à la Ligue des Champions et à la Supercoupe', () => {
    expect(rankingWeight(league)).toBe(RANKING_WEIGHT.core);
    expect(rankingWeight({ name: 'CSFMMPH Ligue des Champions', slug: 'ldc', kind: 'league', category: 'main' }))
      .toBe(RANKING_WEIGHT.core);
    expect(rankingWeight({ name: 'Supercoupe CSFMMPH', slug: 'supercoupe', kind: 'cup', category: 'special' }))
      .toBe(RANKING_WEIGHT.core);
  });

  it('réduit le poids des autres coupes et des sélections', () => {
    expect(rankingWeight({ name: 'Coupe du Nouvel An', slug: 'coupe-nouvel-an', kind: 'cup', category: 'special' }))
      .toBe(RANKING_WEIGHT.cup);
    expect(rankingWeight({ name: 'Coupe du Monde CSFMMPH', slug: 'coupe-du-monde', kind: 'special', category: 'world' }))
      .toBe(RANKING_WEIGHT.world);
  });

  it('fait compter le Week-end Challenge pour 0,45', () => {
    expect(rankingWeight({ name: 'Week-end Challenge', slug: 'week-end-challenge', kind: 'cup', category: 'special' }))
      .toBe(RANKING_WEIGHT.light);
    expect(RANKING_WEIGHT.light).toBe(0.45);
    expect(RANKING_WEIGHT.light).toBeLessThan(RANKING_WEIGHT.cup);
  });

  it('exclut le barrage', () => {
    expect(rankingWeight({ name: 'Barrage Ligue des Champions', slug: 'barrage-ligue-des-champions', kind: 'league', category: 'main' }))
      .toBe(RANKING_WEIGHT.excluded);
  });

  it('fait compter le Week-end Challenge et la Coupe du Nouvel An dans la performance', () => {
    expect(performanceWeight(league)).toBe(RANKING_WEIGHT.core);
    expect(performanceWeight({ name: 'CSFMMPH Ligue des Champions', slug: 'ldc', kind: 'league', category: 'main' }))
      .toBe(RANKING_WEIGHT.core);
    expect(performanceWeight({ name: 'Week-end Challenge', slug: 'week-end-challenge', kind: 'cup', category: 'special' }))
      .toBe(RANKING_WEIGHT.light);
    expect(performanceWeight({ name: 'Coupe du Nouvel An', slug: 'coupe-nouvel-an', kind: 'cup', category: 'special' }))
      .toBe(RANKING_WEIGHT.cup);
    expect(performanceWeight({ name: 'Barrage Ligue des Champions', slug: 'barrage-ligue-des-champions', kind: 'league', category: 'main' }))
      .toBe(RANKING_WEIGHT.excluded);
  });

  it('nomme le périmètre selon les compétitions qui comptent', () => {
    expect(rankingScopeLabel([1, 1])).toBe('Cinq ligues + Ligue des Champions');
    expect(rankingScopeLabel([1, 0.5])).toBe('Cinq ligues, Ligue des Champions et compétitions');
  });
});

describe('moyenne pondérée des notes', () => {
  const match = (rating: number, weight?: number): RatedMatch => ({
    participationId: 'p1',
    goalsFor: 1,
    goalsAgainst: 0,
    rating,
    hasStats: false,
    weight,
  });

  it('fait peser un match de sélection quatre fois moins qu’un match de ligue', () => {
    const ligue = summarisePlayer('p1', [match(8), match(8)]);
    const mixte = summarisePlayer('p1', [match(8), match(8), match(4, RANKING_WEIGHT.world)]);
    expect(ligue.rawAverage).toBe(8);
    // (8 + 8 + 4 × 0,25) / (1 + 1 + 0,25) = 17 / 2,25 ≈ 7,6
    expect(mixte.rawAverage).toBe(7.6);
  });

  it('ignore un match de poids nul', () => {
    expect(summarisePlayer('p1', [match(8), match(2, RANKING_WEIGHT.excluded)]).rawAverage).toBe(8);
  });

  it('compte chaque match pour un quand aucun poids n’est donné', () => {
    expect(summarisePlayer('p1', [match(8), match(6)]).rawAverage).toBe(7);
  });
});
