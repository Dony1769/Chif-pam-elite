import { groupStageFromBuckets } from '../../fixtures';

const buckets = [
  { code: 'Groupe A', ids: ['a1', 'a2', 'a3', 'a4'] },
  { code: 'Groupe B', ids: ['b1', 'b2', 'b3', 'b4'] },
];

describe('calendrier de groupes imposé', () => {
  const fixtures = groupStageFromBuckets(buckets, true);

  it('respecte la composition : personne ne change de groupe', () => {
    for (const fixture of fixtures) {
      const home = fixture.home_participation_id as string;
      const away = fixture.away_participation_id as string;
      expect(home[0]).toBe(away[0]);
      expect(fixture.group_name).toBe(home[0] === 'a' ? 'Groupe A' : 'Groupe B');
    }
  });

  it('donne douze matchs par groupe de quatre en aller-retour', () => {
    expect(fixtures).toHaveLength(24);
    const groupA = fixtures.filter((fixture) => fixture.group_name === 'Groupe A');
    expect(groupA).toHaveLength(12);
    expect(groupA.filter((fixture) => fixture.leg === 2)).toHaveLength(6);
    expect(new Set(groupA.map((fixture) => fixture.matchday))).toEqual(new Set([1, 2, 3, 4, 5, 6]));
  });

  it('oppose chaque paire une fois à l’aller et une fois au retour', () => {
    const pairs = fixtures
      .filter((fixture) => fixture.group_name === 'Groupe A')
      .map((fixture) => `${fixture.home_participation_id}>${fixture.away_participation_id}`);
    expect(new Set(pairs).size).toBe(12);
    for (const pair of pairs) {
      const [home, away] = pair.split('>');
      expect(pairs).toContain(`${away}>${home}`);
    }
  });

  it('refuse un groupe trop court', () => {
    expect(() => groupStageFromBuckets([{ code: 'Groupe A', ids: ['a1'] }], true)).toThrow();
  });
});
