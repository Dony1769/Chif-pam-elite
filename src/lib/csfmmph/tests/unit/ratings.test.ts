import {
  EMPTY_STATS_SIDE,
  RATING_NEUTRAL,
  RATING_TARGET,
  matchRating,
  performanceScore,
  preferredRole,
  roleScores,
  summarisePlayer,
  weightedPerformanceScore,
  type MatchStatsSide,
  type RatedMatch,
} from '@/lib/csfmmph/ratings';

const side = (overrides: Partial<MatchStatsSide> = {}): MatchStatsSide => ({ ...EMPTY_STATS_SIDE, ...overrides });

const rated = (overrides: Partial<RatedMatch> = {}): RatedMatch => ({
  participationId: 'p1',
  goalsFor: 2,
  goalsAgainst: 1,
  rating: 7,
  hasStats: false,
  stats: null,
  ...overrides,
});

describe('matchRating', () => {
  it('récompense la victoire et punit la défaite', () => {
    const win = matchRating({ goalsFor: 3, goalsAgainst: 0 });
    const draw = matchRating({ goalsFor: 1, goalsAgainst: 1 });
    const loss = matchRating({ goalsFor: 0, goalsAgainst: 3 });
    expect(win.total).toBeGreaterThan(draw.total);
    expect(draw.total).toBeGreaterThan(loss.total);
  });

  it('donne la même note à un match sans statistiques qu’un match aux relevés neutres', () => {
    const bare = matchRating({ goalsFor: 2, goalsAgainst: 1 });
    const neutral = matchRating({
      goalsFor: 2,
      goalsAgainst: 1,
      stats: side({ ...RATING_NEUTRAL }),
      opponent: side({ ...RATING_NEUTRAL }),
    });
    expect(bare.total).toBe(neutral.total);
    expect(bare.hasStats).toBe(false);
    expect(neutral.hasStats).toBe(true);
  });

  it('fait monter la note avec la possession et la précision des passes', () => {
    const low = matchRating({
      goalsFor: 1, goalsAgainst: 1, stats: side({ possession: 30, passAccuracy: 60 }),
    });
    const high = matchRating({
      goalsFor: 1, goalsAgainst: 1, stats: side({ possession: 70, passAccuracy: 90 }),
    });
    expect(high.total).toBeGreaterThan(low.total);
  });

  it('fait monter la note avec les tirs cadrés', () => {
    const few = matchRating({ goalsFor: 1, goalsAgainst: 0, stats: side({ shots: 4, shotsOnTarget: 1 }) });
    const many = matchRating({ goalsFor: 1, goalsAgainst: 0, stats: side({ shots: 20, shotsOnTarget: 9 }) });
    expect(many.total).toBeGreaterThan(few.total);
  });

  it('punit les fautes et les hors-jeu', () => {
    const clean = matchRating({ goalsFor: 1, goalsAgainst: 1, stats: side({ fouls: 0, offsides: 0 }) });
    const dirty = matchRating({ goalsFor: 1, goalsAgainst: 1, stats: side({ fouls: 12, offsides: 8 }) });
    expect(clean.total).toBeGreaterThan(dirty.total);
  });

  it('bonifie la clean sheet et sanctionne les tirs cadrés concédés', () => {
    const shutout = matchRating({ goalsFor: 1, goalsAgainst: 0, opponent: side({ shotsOnTarget: 1 }) });
    const siege = matchRating({ goalsFor: 1, goalsAgainst: 0, opponent: side({ shotsOnTarget: 12 }) });
    expect(shutout.total).toBeGreaterThan(siege.total);
  });

  it('borne la note entre 3 et 10', () => {
    const demolition = matchRating({
      goalsFor: 9, goalsAgainst: 0, stats: side({ shots: 40, shotsOnTarget: 20, possession: 80, passAccuracy: 98 }),
    });
    const rout = matchRating({
      goalsFor: 0, goalsAgainst: 9, stats: side({ shots: 1, shotsOnTarget: 0, possession: 20, passAccuracy: 50, fouls: 20 }),
    });
    expect(demolition.total).toBeLessThanOrEqual(10);
    expect(rout.total).toBeGreaterThanOrEqual(3);
  });

  it('arrondit au dixième', () => {
    const rating = matchRating({ goalsFor: 2, goalsAgainst: 2, stats: side({ possession: 53, passAccuracy: 78 }) });
    expect(Math.round(rating.total * 10)).toBe(rating.total * 10);
  });
});

describe('summarisePlayer', () => {
  it('moyenne les notes et mesure la couverture statistique', () => {
    const summary = summarisePlayer('p1', [
      rated({ rating: 8, hasStats: true, stats: side({ shotsOnTarget: 6, possession: 60, passAccuracy: 85 }) }),
      rated({ rating: 6, hasStats: false }),
    ]);
    expect(summary.matches).toBe(2);
    expect(summary.ratedMatches).toBe(2);
    expect(summary.statsMatches).toBe(1);
    expect(summary.rawAverage).toBe(7);
    expect(summary.average).toBe(6.4);
    expect(summary.coverage).toBe(0.5);
    expect(summary.possession).toBe(60);
  });

  it('ignore les matchs sans note', () => {
    const summary = summarisePlayer('p1', [rated({ rating: 8 }), rated({ rating: 0 })]);
    expect(summary.ratedMatches).toBe(1);
    expect(summary.rawAverage).toBe(8);
    expect(summary.average).toBe(6.6);
  });

  it('renvoie une moyenne nulle sans match noté', () => {
    const summary = summarisePlayer('p1', []);
    expect(summary.average).toBe(0);
    expect(summary.coverage).toBe(0);
    expect(roleScores(summary)).toEqual([]);
    expect(preferredRole(summary)).toBe('MID');
  });

  it('distingue un buteur d’un gardien', () => {
    const scorer = summarisePlayer('a', [
      rated({ goalsFor: 4, goalsAgainst: 1, rating: 9, hasStats: true, stats: side({ shotsOnTarget: 8, possession: 45, passAccuracy: 70 }) }),
    ]);
    const keeper = summarisePlayer('b', [
      rated({ goalsFor: 0, goalsAgainst: 0, rating: 8, hasStats: true, stats: side({ shotsOnTarget: 0, possession: 40, passAccuracy: 65 }) }),
    ]);
    expect(preferredRole(scorer)).toBe('ATT');
    expect(preferredRole(keeper)).toBe('GK');
  });

  it('range un gardien à égalité avec la défense dans le champ', () => {
    // Profil réel : un club qui encaisse peu sans produire de jeu obtient le
    // même score en gardien et en défenseur central.
    const summary = {
      ...summarisePlayer('p1', [rated({ goalsFor: 2, goalsAgainst: 0, rating: 6.6 })]),
      average: 6.6,
      attack: 0.538,
      control: 0.5333333333333333,
      defence: 0.8,
    };
    const scores = roleScores(summary);
    expect(scores.find((score) => score.role === 'GK')?.score)
      .toBe(scores.find((score) => score.role === 'DEF')?.score);
    expect(preferredRole(summary)).toBe('DEF');
  });

  it('compte les clean sheets', () => {
    const summary = summarisePlayer('p1', [
      rated({ goalsAgainst: 0 }),
      rated({ goalsAgainst: 2 }),
      rated({ goalsAgainst: 0 }),
      rated({ goalsAgainst: 0 }),
    ]);
    expect(summary.cleanSheetRate).toBe(0.75);
  });

  it('réduit une moyenne sur petit échantillon vers la note neutre', () => {
    const one = summarisePlayer('p1', [rated({ rating: 9 })]);
    expect(one.rawAverage).toBe(9);
    expect(one.average).toBe(6.9);
    expect(one.rawAverage).toBeGreaterThan(one.average);

    const many = summarisePlayer('p2', Array.from({ length: 20 }, () => rated({ rating: 9 })));
    expect(many.average).toBeGreaterThan(one.average);
    expect(many.average).toBeLessThan(9);
  });

  it('ignore le petit échantillon dans le classement des postes', () => {
    const one = summarisePlayer('p1', [rated({ rating: 9 })]);
    const many = summarisePlayer('p2', Array.from({ length: 20 }, () => rated({ rating: 8.5 })));
    expect(many.average).toBeGreaterThan(one.average);
  });

  it('calcule la performance 45/30/25 avec un volume borné', () => {
    const summary = summarisePlayer('p1', Array.from({ length: 10 }, () => rated({
      goalsFor: 2,
      goalsAgainst: 1,
      rating: 7,
    })));
    // 10 victoires 2-1 : résultat 1, attaque 0,5, défense 0,75, volume 10/15.
    expect(performanceScore(summary)).toBe(75.7);
  });

  it('rend une performance nulle sans match joué', () => {
    expect(performanceScore(summarisePlayer('p1', []))).toBe(0);
    expect(RATING_TARGET).toBe(6);
  });

  it('retrouve performanceScore quand tous les matchs pèsent 1', () => {
    const rows = [
      rated({ goalsFor: 3, goalsAgainst: 0, performanceWeight: 1 }),
      rated({ goalsFor: 1, goalsAgainst: 1, performanceWeight: 1 }),
      rated({ goalsFor: 0, goalsAgainst: 2, performanceWeight: 1 }),
    ];
    expect(weightedPerformanceScore(rows)).toBeCloseTo(performanceScore(summarisePlayer('p1', rows)), 0);
  });

  it('pondère le Week-end Challenge à 0,45 et ignore les autres coupes', () => {
    const main = rated({ goalsFor: 4, goalsAgainst: 0, performanceWeight: 1 });
    const weekend = rated({ goalsFor: 0, goalsAgainst: 2, performanceWeight: 0.45 });
    const cup = rated({ goalsFor: 0, goalsAgainst: 5, performanceWeight: 0 });
    expect(weightedPerformanceScore([main, weekend])).not.toBe(weightedPerformanceScore([main]));
    expect(weightedPerformanceScore([main, cup])).toBe(weightedPerformanceScore([main]));
  });
});
