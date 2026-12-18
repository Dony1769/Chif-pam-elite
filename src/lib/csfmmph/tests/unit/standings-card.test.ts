import { standingsCardFilename, standingsCardHeight, standingsCardRows, standingsCardSummary } from '../../standings-card';
import type { StandingRowView } from '../../championship-view';

function row(overrides: Partial<StandingRowView>): StandingRowView {
  return {
    position: 1,
    participation_id: 'p1',
    member_id: 'm1',
    nickname: 'HUIKLOM',
    community_code: 'CSF-000003',
    display_name: null,
    logo_path: null,
    club_name: 'Violette AC',
    played: 5,
    wins: 4,
    draws: 1,
    losses: 0,
    goals_for: 12,
    goals_against: 3,
    goal_diff: 9,
    points: 13,
    h2h_points: 0,
    form: ['W', 'W', 'D', 'W', 'W'],
    cleanSheets: 2,
    biggestWin: null,
    zones: [],
    ...overrides,
  };
}

describe('carte de classement', () => {
  it('reprend les colonnes du classement et le signe de la différence', () => {
    const [first] = standingsCardRows([row({})]);
    expect(first).toMatchObject({
      position: 1,
      name: 'HUIKLOM',
      club: 'Violette AC',
      played: 5,
      points: 13,
      diff: '+9',
      zone: null,
    });
  });

  it('garde la différence négative telle quelle', () => {
    const [last] = standingsCardRows([row({ position: 10, goal_diff: -7 })]);
    expect(last.diff).toBe('-7');
  });

  it('retient la première zone autre que « other »', () => {
    const [champion] = standingsCardRows([
      row({ zones: [{ type: 'other', label: 'Maintenu' }, { type: 'champion', label: 'Champion' }] }),
    ]);
    expect(champion.zone).toBe('champion');
  });

  it('grandit avec l’effectif : 24 joueurs tiennent dans la carte', () => {
    expect(standingsCardHeight(24)).toBeGreaterThan(standingsCardHeight(10));
    expect(standingsCardHeight(10)).toBeGreaterThan(1000);
  });

  it('résume le nombre de joueurs et de journées jouées', () => {
    const rows = standingsCardRows([row({ played: 5 }), row({ participation_id: 'p2', played: 7 })]);
    expect(standingsCardSummary(rows)).toEqual({ players: 2, matchdays: 7 });
  });

  it('nomme le fichier avec la saison', () => {
    expect(standingsCardFilename({ slug: 'csfmmph-bundesliga', seasonLabel: 'Saison 2026-2027' })).toBe(
      'csfmmph-csfmmph-bundesliga-saison-2026-2027-classement.png',
    );
    expect(standingsCardFilename({ slug: 'csfmmph-bundesliga', seasonLabel: null })).toBe(
      'csfmmph-csfmmph-bundesliga-classement.png',
    );
  });
});
