import {
  ratingBarPercents,
  seasonXiCardFilename,
  seasonXiCardPath,
  topPlayersCardFilename,
  topPlayersCardPath,
  topPlayersCardRows,
  xiCardFilled,
  xiCardRows,
} from '../../season-cards';
import type { LineupCandidate } from '../../lineup';
import type { LineupSlot } from '../../championship-view';

function slot(over: Partial<LineupSlot> & Pick<LineupSlot, 'id' | 'role'>): LineupSlot {
  return { label: over.role, player: null, ...over } as LineupSlot;
}

function candidate(name: string, average: number, matches = 2): LineupCandidate {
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
      statsMatches: matches,
      average,
      coverage: 1,
      goalsPerMatch: 0,
      concededPerMatch: 0,
    } as LineupCandidate['summary'],
  };
}

describe('image du onze de la saison', () => {
  it('garde les postes vides visibles', () => {
    const rows = xiCardRows([
      slot({ id: 'GK-0', role: 'GK', player: { name: 'Derby03', clubName: 'Manchester City', rating: 7.5 } as never }),
      slot({ id: 'DEF-0', role: 'DEF' }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: 'Derby03', club: 'Manchester City', rating: 7.5 });
    expect(rows[1]).toMatchObject({ name: null, rating: null });
    expect(xiCardFilled(rows)).toBe(1);
  });

  it('nomme le fichier d’après la saison, sans accent', () => {
    expect(seasonXiCardFilename('Saison 2026 – Élite')).toBe('csfmmph-onze-saison-2026-elite.png');
    expect(seasonXiCardFilename(null)).toBe('csfmmph-onze-saison.png');
  });

  it('expose une URL de route avec ou sans cache-buster', () => {
    expect(seasonXiCardPath()).toBe('/api/csfmmph/season-xi-card');
    expect(seasonXiCardPath(42)).toBe('/api/csfmmph/season-xi-card?v=42');
    expect(topPlayersCardPath(42)).toBe('/api/csfmmph/top-players-card?v=42');
    expect(topPlayersCardFilename()).toBe('csfmmph-top-20.png');
  });
});

describe('image des vingt meilleures notes', () => {
  it('numérote de 1 à 20 et arrondit la note à deux décimales', () => {
    const rows = topPlayersCardRows(Array.from({ length: 24 }, (_, index) => candidate(`P${index + 1}`, 7.1234)));
    expect(rows).toHaveLength(20);
    expect(rows[0]).toMatchObject({ rank: 1, name: 'P1', rating: 7.12, club: 'P1 FC', matches: 2 });
    expect(rows[19].rank).toBe(20);
  });

  it('accepte moins de vingt joueurs sans trouer la liste', () => {
    const rows = topPlayersCardRows([candidate('A', 6.5), candidate('B', 6.4)]);
    expect(rows.map((row) => row.rank)).toEqual([1, 2]);
  });

  it('déduit le poste de la ligne de statistiques', () => {
    const [row] = topPlayersCardRows([candidate('Gardien', 6.9)]);
    expect(['GK', 'DEF', 'MID', 'ATT']).toContain(row.role);
  });
});

describe('échelle des barres du classement', () => {
  const rows = (ratings: number[]) => ratings.map((rating, index) => ({
    rank: index + 1,
    name: `P${index + 1}`,
    club: null,
    rating,
    matches: 3,
    role: 'MID' as const,
  }));

  it('donne 100 % à la meilleure note et 26 % à la dernière', () => {
    expect(ratingBarPercents(rows([7.2, 6.6, 6.0]))).toEqual([100, 63, 26]);
  });

  it('ne divise pas par zéro quand toutes les notes sont égales', () => {
    expect(ratingBarPercents(rows([6.5, 6.5]))).toEqual([100, 100]);
  });

  it('rend une barre par ligne, dans l’ordre du classement', () => {
    const percents = ratingBarPercents(rows([7.2, 7.1, 7.0, 6.9]));
    expect(percents).toHaveLength(4);
    expect([...percents].sort((a, b) => b - a)).toEqual(percents);
  });

  it('reste vide sans joueur', () => {
    expect(ratingBarPercents([])).toEqual([]);
  });
});
