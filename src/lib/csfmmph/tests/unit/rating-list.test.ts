import type { LineupCandidate } from '../../lineup';
import { ratingRows } from '../../rating-list';

function candidate(name: string, average: number, matches = 3): LineupCandidate {
  return {
    participationId: name,
    memberId: name,
    name,
    code: `CSF-${name}`,
    clubName: `${name} FC`,
    logoPath: null,
    goals: 0,
    conceded: 0,
    cleanSheets: 0,
    summary: {
      participationId: name,
      matches,
      ratedMatches: matches,
      statsMatches: 3,
      average,
      rawAverage: average,
      confidence: 0.3,
      coverage: 1,
      goalsPerMatch: 0,
      concededPerMatch: 0,
      cleanSheetRate: 0,
      shotsOnTargetPerMatch: 0,
      possession: 50,
      passAccuracy: 75,
      wins: 0,
      draws: 0,
      losses: 0,
      attack: 0.5,
      control: 0.5,
      defence: 0.5,
    },
  };
}

describe('classement des notes', () => {
  it('affiche les notes de la plus haute à la plus basse', () => {
    const rows = ratingRows([
      candidate('Basse', 6.1),
      candidate('Haute', 6.9),
      candidate('Moyenne', 6.5),
    ], 3);
    expect(rows.map((row) => row.name)).toEqual(['Haute', 'Moyenne', 'Basse']);
    expect(rows.map((row) => row.rank)).toEqual([1, 2, 3]);
  });

  it('applique la limite après le tri', () => {
    const rows = ratingRows([
      candidate('Basse', 6.1),
      candidate('Haute', 6.9),
      candidate('Moyenne', 6.5),
    ], 2);
    expect(rows.map((row) => row.name)).toEqual(['Haute', 'Moyenne']);
  });

  it('départage à note égale par les matchs puis le nom, avant de couper', () => {
    const rows = ratingRows([
      candidate('Zed', 6.3, 5),
      candidate('Amy', 6.3, 5),
      candidate('Bob', 6.3, 11),
      candidate('Plus', 6.1, 20),
    ], 2);
    expect(rows.map((row) => row.name)).toEqual(['Bob', 'Amy']);
  });
});
