import { buildXi, buildXiFromMatches, lineupCandidates, ratedMatchesOf } from '@/lib/csfmmph/lineup';
import type { ChampionshipMatch } from '@/lib/csfmmph/championship-view';

function match(overrides: Partial<ChampionshipMatch> = {}): ChampionshipMatch {
  return {
    id: 'm1',
    matchday: 1,
    roundLabel: 'Journée 1',
    stage: 'league',
    groupName: null,
    status: 'validated',
    scheduledAt: null,
    leg: 1,
    bracketSlot: null,
    home: { participationId: 'a', name: 'A', nickname: 'Alpha', code: 'A-1', clubName: null, logoPath: null },
    away: { participationId: 'b', name: 'B', nickname: 'Bravo', code: 'B-1', clubName: null, logoPath: null },
    homeScore: 3,
    awayScore: 0,
    homePenalties: null,
    awayPenalties: null,
    counted: true,
    stats: null,
    ...overrides,
  };
}

const ids = (slots: ReturnType<typeof buildXi>) =>
  slots.map((slot) => slot.player?.participationId ?? null);

describe('ratedMatchesOf', () => {
  it('note les deux camps d’un match validé', () => {
    const rows = ratedMatchesOf([match()]);
    expect(rows).toHaveLength(2);
    expect(rows[0].rating).toBeGreaterThan(rows[1].rating);
  });

  it('ignore un match ouvert ou reporté', () => {
    expect(ratedMatchesOf([match({ counted: false, status: 'live' })])).toHaveLength(0);
    expect(ratedMatchesOf([match({ counted: false, status: 'postponed' })])).toHaveLength(0);
  });

  it('filtre sur la journée demandée', () => {
    const rows = ratedMatchesOf([match({ matchday: 1 }), match({ id: 'm2', matchday: 2 })], 2);
    expect(rows).toHaveLength(2);
  });

  it('fait compter les statistiques dans la note', () => {
    const bare = ratedMatchesOf([match()]);
    const withStats = ratedMatchesOf([match({
      stats: {
        home: { shots: 22, shotsOnTarget: 11, possession: 68, passAccuracy: 90, fouls: 5, offsides: 1 },
        away: { shots: 2, shotsOnTarget: 0, possession: 32, passAccuracy: 61, fouls: 18, offsides: 6 },
      },
    })]);
    expect(withStats[0].rating).toBeGreaterThan(bare[0].rating);
    expect(withStats[0].hasStats).toBe(true);
  });
});

describe('buildXi', () => {
  it('remplit un 4-3-3 quand l’effectif suffit', () => {
    const matches: ChampionshipMatch[] = [];
    const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
    letters.forEach((letter, index) => {
      matches.push(match({
        id: `m-${letter}`,
        home: { participationId: letter, name: letter, nickname: letter.toUpperCase(), code: letter, clubName: null, logoPath: null },
        away: { participationId: 'z', name: 'z', nickname: 'Z', code: 'z', clubName: null, logoPath: null },
        homeScore: 1 + index,
        awayScore: 0,
      }));
    });
    const slots = buildXiFromMatches(matches);
    expect(slots.filter((slot) => slot.player)).toHaveLength(11);
  });

  it('ne place jamais deux fois le même player', () => {
    const slots = buildXiFromMatches([match(), match({ id: 'm2', matchday: 2 })]);
    const placed = ids(slots).filter(Boolean);
    expect(new Set(placed).size).toBe(placed.length);
  });

  it('laisse un poste vide plutôt que de dupliquer', () => {
    const slots = buildXi(lineupCandidates([match()]));
    expect(slots.filter((slot) => slot.player)).toHaveLength(2);
  });

  it('renvoie onze postes vides sans match compté', () => {
    const slots = buildXiFromMatches([match({ counted: false })]);
    expect(slots).toHaveLength(11);
    expect(slots.every((slot) => slot.player === null)).toBe(true);
  });

  it('place le meilleur gardien dans les buts', () => {
    const matches: ChampionshipMatch[] = [
      match({
        home: { participationId: 'gk', name: 'gk', nickname: 'Mur', code: 'GK', clubName: null, logoPath: null },
        away: { participationId: 'x', name: 'x', nickname: 'X', code: 'X', clubName: null, logoPath: null },
        homeScore: 0, awayScore: 0,
      }),
      match({
        id: 'm2',
        home: { participationId: 'st', name: 'st', nickname: 'Buteur', code: 'ST', clubName: null, logoPath: null },
        away: { participationId: 'y', name: 'y', nickname: 'Y', code: 'Y', clubName: null, logoPath: null },
        homeScore: 5, awayScore: 1,
      }),
    ];
    const slots = buildXiFromMatches(matches);
    const keeper = slots.find((slot) => slot.role === 'GK');
    expect(keeper?.player?.participationId).toBe('gk');
  });
});
