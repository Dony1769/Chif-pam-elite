import { buildBench, buildXi, buildXiFromMatches, lineupCandidates, ratedMatchesOf } from '@/lib/csfmmph/lineup';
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

describe('buildXi — duplication et seuil', () => {
  /** Deux matchs : un joueur écrase tout, un second suit, les autres sont neutres. */
  function dominant() {
    return [
      match({
        id: 'd1',
        home: { participationId: 'star', name: 'star', nickname: 'Star', code: 'S', clubName: null, logoPath: null },
        away: { participationId: 'n1', name: 'n1', nickname: 'N1', code: 'N1', clubName: null, logoPath: null },
        homeScore: 6, awayScore: 0,
        stats: {
          home: { shots: 24, shotsOnTarget: 14, possession: 70, passAccuracy: 92, fouls: 4, offsides: 0 },
          away: { shots: 2, shotsOnTarget: 0, possession: 30, passAccuracy: 55, fouls: 20, offsides: 7 },
        },
      }),
      match({
        id: 'd2',
        home: { participationId: 'n2', name: 'n2', nickname: 'N2', code: 'N2', clubName: null, logoPath: null },
        away: { participationId: 'n3', name: 'n3', nickname: 'N3', code: 'N3', clubName: null, logoPath: null },
        homeScore: 0, awayScore: 0,
      }),
    ];
  }

  it('place deux fois le meilleur player quand la duplication est autorisée', () => {
    const slots = buildXi(lineupCandidates(dominant()), { maxPerPlayer: 2 });
    expect(ids(slots).filter((id) => id === 'star')).toHaveLength(2);
  });

  it('ne double que le meilleur player, jamais les autres', () => {
    const slots = buildXi(lineupCandidates(dominant()), { maxPerPlayer: 2 });
    const counts = new Map<string, number>();
    for (const id of ids(slots).filter((id): id is string => id !== null)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const doubled = [...counts.entries()].filter(([, count]) => count > 1);
    expect(doubled.map(([id]) => id)).toEqual(['star']);
  });

  it('ne duplique personne par défaut', () => {
    const slots = buildXi(lineupCandidates(dominant()));
    expect(ids(slots).filter((id) => id === 'star')).toHaveLength(1);
  });

  it('écarte les notes sous le seuil', () => {
    const candidates = lineupCandidates(dominant());
    const low = candidates.map((candidate) => ({ ...candidate, summary: { ...candidate.summary, average: 5.4 } }));
    expect(buildXi(low, { minRating: 6 }).every((slot) => slot.player === null)).toBe(true);
  });

  it('garde les notes au seuil ou au-dessus', () => {
    const candidates = lineupCandidates(dominant());
    const atSix = candidates.map((candidate) => ({ ...candidate, summary: { ...candidate.summary, average: 6 } }));
    expect(buildXi(atSix, { minRating: 6 }).some((slot) => slot.player !== null)).toBe(true);
  });
});

describe('buildBench', () => {
  /** Seize joueurs qui gagnent par des écarts différents, plus un faire-valoir. */
  function wideRoster(): ChampionshipMatch[] {
    return Array.from({ length: 16 }, (_, index) => match({
      id: `w-${index}`,
      home: { participationId: `p${index}`, name: `p${index}`, nickname: `P${index}`, code: `P${index}`, clubName: null, logoPath: null },
      away: { participationId: 'z', name: 'z', nickname: 'Z', code: 'z', clubName: null, logoPath: null },
      homeScore: 1 + index,
      awayScore: 0,
    }));
  }

  const xiIds = (slots: ReturnType<typeof buildXi>) =>
    slots.flatMap((slot) => (slot.player ? [slot.player.participationId] : []));

  it('propose cinq places : un gardien, un défenseur, un milieu, deux attaquants', () => {
    const bench = buildBench(lineupCandidates(wideRoster()), { minRating: 6 });
    expect(bench).toHaveLength(5);
    expect(bench.map((slot) => slot.role)).toEqual(['GK', 'DEF', 'MID', 'ATT', 'ATT']);
  });

  it('remplit le banc quand l’effectif le permet', () => {
    const candidates = lineupCandidates(wideRoster());
    const xi = buildXi(candidates, { minRating: 6 });
    const bench = buildBench(candidates, { minRating: 6, used: xiIds(xi) });
    expect(bench.filter((slot) => slot.player)).toHaveLength(5);
  });

  it('ne met jamais un titulaire sur le banc', () => {
    const candidates = lineupCandidates(wideRoster());
    const xi = buildXi(candidates, { minRating: 6 });
    const bench = buildBench(candidates, { minRating: 6, used: xiIds(xi) });
    const onPitch = new Set(xiIds(xi));
    expect(bench.every((slot) => !slot.player || !onPitch.has(slot.player.participationId))).toBe(true);
  });

  it('ne duplique pas un remplaçant', () => {
    const bench = buildBench(lineupCandidates(wideRoster()), { minRating: 6 });
    const ids = xiIds(bench);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('applique le seuil de 6 de moyenne', () => {
    const low = lineupCandidates(wideRoster())
      .map((candidate) => ({ ...candidate, summary: { ...candidate.summary, average: 5.2 } }));
    expect(buildBench(low, { minRating: 6 }).every((slot) => slot.player === null)).toBe(true);
  });

  it('laisse des places vides plutôt que d’inventer un joueur', () => {
    const bench = buildBench(lineupCandidates([match()]), { minRating: 6 });
    expect(bench).toHaveLength(5);
    expect(bench.filter((slot) => slot.player).length).toBeLessThan(5);
  });
});
