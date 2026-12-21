import {
  MATCHDAY_CARD_SIZE,
  matchdayCardDensity,
  matchdayCardListBudget,
  matchdayCardListHeight,
} from '../../matchday-card';

describe('carte de journée', () => {
  it('garde toutes les rencontres au-dessus du pied de carte', () => {
    for (let count = 1; count <= 16; count += 1) {
      const density = matchdayCardDensity(count);
      const height = matchdayCardListHeight(count, density);
      expect(height).toBeLessThanOrEqual(matchdayCardListBudget(density));
    }
  });

  it('garde la grande taille pour une journée de ligue', () => {
    expect(matchdayCardDensity(5).title).toBe(92);
    expect(matchdayCardDensity(6).title).toBe(92);
  });

  it('resserre une journée de Ligue des Champions', () => {
    const density = matchdayCardDensity(12);
    expect(density.title).toBeLessThan(92);
    expect(density.crest).toBeLessThan(46);
    expect(matchdayCardListHeight(12, density)).toBeLessThan(matchdayCardListBudget(density));
  });

  it('ne descend jamais sous la carte', () => {
    const density = matchdayCardDensity(16);
    expect(matchdayCardListBudget(density)).toBeGreaterThan(0);
    expect(MATCHDAY_CARD_SIZE.height).toBe(1350);
  });
});
