import { buildPhaseFixtures } from '../../engine';

describe('buildPhaseFixtures', () => {
  it('ajoute un match de classement quand la phase le demande', () => {
    const ids = ['p1', 'p2', 'p3', 'p4'];
    const fixtures = buildPhaseFixtures(
      { code: 'ko', name: 'Tableau', type: 'knockout', third_place: true },
      ids.map((id, index) => ({ participation_id: id, seed: index + 1 })),
    );

    expect(fixtures.filter((fixture) => fixture.stage === 'knockout')).toHaveLength(3);
    const placement = fixtures.find((fixture) => fixture.stage === 'placement');
    expect(placement).toMatchObject({
      bracket_slot: 4,
      round_no: 1,
      home_participation_id: null,
      away_participation_id: null,
    });
  });
});
