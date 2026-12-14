import { buildFixtures, groupKnockoutFixtures, groupStage, knockout, returnLegs, roundNumberOf, roundRobin } from '../../fixtures';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('roundRobin', () => {
  it('génère toutes les paires une seule fois pour un nombre pair', () => {
    const fixtures = roundRobin(ids(4), false);
    expect(fixtures).toHaveLength(6);
    const pairs = new Set(fixtures.map((f) => [f.home_participation_id, f.away_participation_id].sort().join('-')));
    expect(pairs.size).toBe(6);
    expect(fixtures.every((f) => f.home_participation_id && f.away_participation_id)).toBe(true);
  });

  it('gère un nombre impair avec exemption', () => {
    const fixtures = roundRobin(ids(5), false);
    expect(fixtures).toHaveLength(10);
    expect(fixtures.some((f) => f.home_participation_id === '__BYE__')).toBe(false);
    const played = new Set(fixtures.flatMap((f) => [f.home_participation_id, f.away_participation_id]));
    expect(played.size).toBe(5);
  });

  it('inverse les côtés au retour', () => {
    const fixtures = roundRobin(ids(4), true);
    expect(fixtures).toHaveLength(12);
    const first = fixtures[0];
    const reverse = fixtures.find(
      (f) => f.leg === 2 && f.home_participation_id === first.away_participation_id
        && f.away_participation_id === first.home_participation_id,
    );
    expect(reverse).toBeDefined();
  });
});

describe('groupStage', () => {
  it('répartit les participants et nomme les groupes', () => {
    const fixtures = groupStage(ids(8), 2, false);
    expect(fixtures).toHaveLength(12);
    expect(new Set(fixtures.map((f) => f.group_name))).toEqual(new Set(['Groupe A', 'Groupe B']));
    for (const group of ['Groupe A', 'Groupe B']) {
      const players = new Set(fixtures.filter((f) => f.group_name === group)
        .flatMap((f) => [f.home_participation_id, f.away_participation_id]));
      expect(players.size).toBe(4);
    }
  });

  it('refuse un groupe incomplet', () => {
    expect(() => groupStage(ids(3), 2, false)).toThrow();
  });
});

describe('knockout', () => {
  it('génère un tableau complet pour une puissance de deux', () => {
    const fixtures = knockout(ids(8), false);
    expect(fixtures).toHaveLength(7);
    const firstRound = fixtures.filter((f) => f.round_label === 'Quarts de finale');
    expect(firstRound).toHaveLength(4);
    const players = firstRound.flatMap((f) => [f.home_participation_id, f.away_participation_id]);
    expect(new Set(players).size).toBe(8);
  });

  it('gère les exemptions sans match fantôme', () => {
    const fixtures = knockout(ids(6), true);
    expect(fixtures).toHaveLength(5);
    const roundOne = fixtures.filter((f) => f.round_label === 'Quarts de finale');
    expect(roundOne.every((f) => f.home_participation_id && f.away_participation_id)).toBe(true);
    const semifinalSides = fixtures
      .filter((f) => f.round_label === 'Demi-finales')
      .flatMap((f) => [f.home_participation_id, f.away_participation_id])
      .filter(Boolean);
    expect(semifinalSides.length).toBe(2);
  });

  it('refuse les exemptions désactivées', () => {
    expect(() => knockout(ids(6), false)).toThrow();
  });

  it('utilise des slots uniques avec la finale au slot 1', () => {
    const fixtures = knockout(ids(8), false);
    const slots = fixtures.map((fixture) => fixture.bracket_slot);
    expect(new Set(slots).size).toBe(slots.length);
    expect(fixtures.find((fixture) => fixture.round_label === 'Finale')?.bracket_slot).toBe(1);
    expect(
      fixtures
        .filter((fixture) => fixture.round_label === 'Demi-finales')
        .map((fixture) => fixture.bracket_slot)
        .sort(),
    ).toEqual([2, 3]);
  });
});

describe('groupKnockoutFixtures', () => {
  const results = [
    { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p2', home_score: 2, away_score: 0 },
    { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p3', home_score: 1, away_score: 0 },
    { group_name: 'Groupe A', home_participation_id: 'p2', away_participation_id: 'p3', home_score: 3, away_score: 1 },
    { group_name: 'Groupe B', home_participation_id: 'p4', away_participation_id: 'p5', home_score: 2, away_score: 1 },
    { group_name: 'Groupe B', home_participation_id: 'p4', away_participation_id: 'p6', home_score: 4, away_score: 0 },
    { group_name: 'Groupe B', home_participation_id: 'p5', away_participation_id: 'p6', home_score: 2, away_score: 0 },
  ];

  it('qualifie les deux premiers de chaque groupe', () => {
    const fixtures = groupKnockoutFixtures(results, 2);
    expect(fixtures).toHaveLength(3);
    const semifinals = fixtures.filter((fixture) => fixture.round_label === 'Demi-finales');
    expect(semifinals).toHaveLength(2);
    expect(semifinals.map((fixture) => fixture.bracket_slot).sort()).toEqual([2, 3]);
    const qualified = semifinals.flatMap((fixture) => [fixture.home_participation_id, fixture.away_participation_id]);
    expect(new Set(qualified)).toEqual(new Set(['p1', 'p2', 'p4', 'p5']));
    expect(fixtures.find((fixture) => fixture.round_label === 'Finale')?.bracket_slot).toBe(1);
  });

  it('refuse un tableau non puissance de deux', () => {
    expect(() => groupKnockoutFixtures(results, 3)).toThrow();
  });

  it('ajoute l\'aller-retour sauf pour la finale', () => {
    const fixtures = groupKnockoutFixtures(results, 2, { win: 3, draw: 1, loss: 0 }, 0, { twoLegged: true });
    // 2 demies en aller-retour + 1 finale sèche.
    expect(fixtures).toHaveLength(5);
    const semifinals = fixtures.filter((fixture) => fixture.round_label.startsWith('Demi-finales'));
    expect(semifinals).toHaveLength(4);
    expect(semifinals.filter((fixture) => fixture.leg === 2)).toHaveLength(2);
    const final = fixtures.filter((fixture) => fixture.round_label === 'Finale');
    expect(final).toHaveLength(1);
    expect(final[0].leg).toBe(1);
  });
});

describe('returnLegs', () => {
  it('double chaque tour sauf la finale et inverse les côtés', () => {
    const base = knockout(ids(4), false);
    const expanded = returnLegs(base);
    expect(base).toHaveLength(3);
    expect(expanded).toHaveLength(5);

    const semifinalFirst = expanded.find((fixture) => fixture.round_label === 'Demi-finales');
    const semifinalReturn = expanded.find((fixture) => fixture.round_label === 'Demi-finales (retour)');
    expect(semifinalFirst).toMatchObject({ leg: 1, round_no: 2 });
    expect(semifinalReturn).toMatchObject({ leg: 2, round_no: 2 });
    expect(semifinalReturn?.home_participation_id).toBe(semifinalFirst?.away_participation_id);
    expect(semifinalReturn?.away_participation_id).toBe(semifinalFirst?.home_participation_id);

    const final = expanded.filter((fixture) => fixture.round_label === 'Finale');
    expect(final).toHaveLength(1);
    expect(final[0].round_no).toBe(1);
  });

  it('numérote les tours de la finale vers le premier tour', () => {
    expect(roundNumberOf('Finale')).toBe(1);
    expect(roundNumberOf('Demi-finales')).toBe(2);
    expect(roundNumberOf('Quarts de finale')).toBe(3);
    expect(roundNumberOf('Huitièmes de finale')).toBe(4);
    expect(roundNumberOf('Huitièmes de finale (retour)')).toBe(4);
  });
});

describe('buildFixtures', () => {
  it('dispatche selon le format', () => {
    expect(buildFixtures('league_single', ids(4), {})).toHaveLength(6);
    expect(buildFixtures('league_double', ids(4), {})).toHaveLength(12);
    expect(buildFixtures('knockout_single', ids(4), { allow_byes: true })).toHaveLength(3);
    expect(() => buildFixtures('inconnu', ids(4), {})).toThrow();
  });
});
