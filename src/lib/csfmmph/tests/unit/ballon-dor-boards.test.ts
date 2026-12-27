import { buildContenderRows, buildOfficialRows } from '../../ballon-dor-boards';

const summary = { average: 6.5, matches: 7 };

describe('tableaux du Ballon d’Or', () => {
  it('classe les prétendants par valeur de nomination', () => {
    const rows = buildContenderRows([
      { memberId: 'a', name: 'A', code: 'A-1', clubName: 'Club A', summary, value: 40 },
      { memberId: 'b', name: 'B', code: 'B-1', clubName: null, summary, value: 70, performance: 80, honoursScore: 20 },
    ]);
    expect(rows.map((row) => [row.rank, row.name, row.score])).toEqual([
      [1, 'B', 70],
      [2, 'A', 40],
    ]);
    expect(rows[0].club).toBeNull();
    expect(rows[0].performance).toBe(80);
    expect(rows[0].honours).toBe(20);
  });

  it('conserve l’ordre officiel du scrutin', () => {
    const rows = buildOfficialRows([
      { memberId: 'x', nickname: 'X', communityCode: 'X-1', club: 'X', matches: 10, rating: 6.7, performance: 80, honours: 30, score: 91, place: 2 },
      { memberId: 'y', nickname: 'Y', communityCode: 'Y-1', club: 'Y', matches: 12, rating: 6.8, performance: 85, honours: 20, score: 95, place: 1 },
    ]);
    expect(rows.map((row) => [row.rank, row.name, row.score])).toEqual([
      [1, 'Y', 95],
      [2, 'X', 91],
    ]);
  });

  it('limite le tableau des prétendants', () => {
    const rows = buildContenderRows(Array.from({ length: 25 }, (_, index) => ({
      memberId: String(index),
      name: `P${index}`,
      code: `P-${index}`,
      clubName: null,
      summary,
      value: index,
    })), 20);
    expect(rows).toHaveLength(20);
    expect(rows[0].name).toBe('P24');
  });
});
