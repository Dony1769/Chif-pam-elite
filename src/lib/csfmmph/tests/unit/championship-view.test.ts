import type { CsfStandingRow } from '../../types';
import {
  applyLeagueZones, buildDefences, buildLineup, buildLineupForMatchday, buildMatchdayLineup, buildPhaseTables,
  buildScorers, buildSeasonSummary, finishedMatchdays, lineupMatchday,
  buildStandingViews, buildZones,
  computeForm, computeTeamExtras, filterMatches, matchCounts, matchOutcome, matchdaysOf, nextMatches,
  recentResults, splitRounds,
  type ChampionshipMatch, type ChampionshipSide,
} from '../../championship-view';

const side = (id: string, name = id): ChampionshipSide => ({
  participationId: id,
  name,
  nickname: name,
  code: `CSF-${id}`,
  clubName: null,
  logoPath: null,
});

function match(
  id: string,
  home: string,
  away: string,
  homeScore: number | null,
  awayScore: number | null,
  extra: Partial<ChampionshipMatch> = {},
): ChampionshipMatch {
  const counted = extra.counted ?? (homeScore !== null && awayScore !== null);
  return {
    id,
    matchday: extra.matchday ?? null,
    roundLabel: extra.roundLabel ?? null,
    stage: extra.stage ?? 'league',
    groupName: extra.groupName ?? null,
    status: extra.status ?? (counted ? 'validated' : 'scheduled'),
    scheduledAt: extra.scheduledAt ?? null,
    leg: 1,
    bracketSlot: extra.bracketSlot ?? null,
    home: side(home),
    away: side(away),
    homeScore,
    awayScore,
    homePenalties: extra.homePenalties ?? null,
    awayPenalties: extra.awayPenalties ?? null,
    counted,
  };
}

const standings: CsfStandingRow[] = [
  {
    position: 1, participation_id: 'a', member_id: 'ma', nickname: 'Alpha', community_code: 'CSF-1',
    display_name: null, logo_path: null, club_name: 'Club A', played: 3, wins: 3, draws: 0, losses: 0,
    goals_for: 7, goals_against: 1, goal_diff: 6, points: 9, h2h_points: 0,
  },
  {
    position: 2, participation_id: 'b', member_id: 'mb', nickname: 'Bravo', community_code: 'CSF-2',
    display_name: null, logo_path: null, club_name: null, played: 3, wins: 1, draws: 1, losses: 1,
    goals_for: 3, goals_against: 3, goal_diff: 0, points: 4, h2h_points: 0,
  },
  {
    position: 3, participation_id: 'c', member_id: 'mc', nickname: 'Charlie', community_code: 'CSF-3',
    display_name: null, logo_path: null, club_name: null, played: 0, wins: 0, draws: 0, losses: 0,
    goals_for: 0, goals_against: 0, goal_diff: 0, points: 0, h2h_points: 0,
  },
];

describe('matchCounts / matchOutcome', () => {
  it('ne compte que les matchs validés ou gagnés par forfait', () => {
    expect(matchCounts('validated')).toBe(true);
    expect(matchCounts('forfeit')).toBe(true);
    expect(matchCounts('submitted')).toBe(false);
    expect(matchCounts('scheduled')).toBe(false);
  });

  it('calcule le résultat du point de vue de chaque camp', () => {
    const game = match('m1', 'a', 'b', 2, 1);
    expect(matchOutcome(game, 'a')).toBe('W');
    expect(matchOutcome(game, 'b')).toBe('L');
    expect(matchOutcome(match('m2', 'a', 'b', 1, 1), 'b')).toBe('D');
    expect(matchOutcome(match('m3', 'a', 'b', null, null), 'a')).toBeNull();
    expect(matchOutcome(match('m4', 'a', 'b', 2, 0, { counted: false }), 'a')).toBeNull();
  });
});

describe('computeForm', () => {
  it('renvoie les cinq derniers résultats, du plus récent au plus ancien', () => {
    const games = [
      match('m1', 'a', 'b', 1, 0, { matchday: 1 }),
      match('m2', 'a', 'b', 0, 2, { matchday: 2 }),
      match('m3', 'a', 'b', 3, 3, { matchday: 3 }),
      match('m4', 'a', 'b', 2, 1, { matchday: 4 }),
      match('m5', 'a', 'b', 0, 1, { matchday: 5 }),
      match('m6', 'a', 'b', 4, 0, { matchday: 6 }),
    ];
    expect(computeForm(games, 'a')).toEqual(['W', 'L', 'W', 'D', 'L']);
  });

  it('ignore les matchs non comptés', () => {
    const games = [match('m1', 'a', 'b', 1, 0, { matchday: 1 }), match('m2', 'a', 'b', 0, 5, { matchday: 2, counted: false })];
    expect(computeForm(games, 'a')).toEqual(['W']);
  });
});

describe('computeTeamExtras', () => {
  it('compte les clean sheets et la plus large victoire', () => {
    const games = [
      match('m1', 'a', 'b', 3, 0, { matchday: 1 }),
      match('m2', 'a', 'c', 5, 1, { matchday: 2 }),
      match('m3', 'a', 'b', 0, 0, { matchday: 3 }),
    ];
    const extras = computeTeamExtras(games, 'a');
    expect(extras.cleanSheets).toBe(2);
    expect(extras.biggestWin).toEqual({ margin: 4, label: '5–1 vs c' });
  });
});

describe('buildZones', () => {
  it('déploie les règles de qualification sur les positions concernées', () => {
    const zones = buildZones(
      [
        { position_from: 1, position_to: 2, qualification_type: 'direct', target_championship_id: 'champions' },
        { position_from: 5, position_to: 5, qualification_type: 'playoff', target_championship_id: 'champions' },
      ],
      { champions: 'Ligue des Champions' },
    );
    expect(zones[1]).toEqual([{ type: 'direct', label: 'Qualification · Ligue des Champions' }]);
    expect(zones[2]).toHaveLength(1);
    expect(zones[5]).toEqual([{ type: 'playoff', label: 'Barrage · Ligue des Champions' }]);
    expect(zones[3]).toBeUndefined();
  });

  it('affiche en barrage une qualification directe vers le barrage LdC', () => {
    const zones = buildZones(
      [{ position_from: 5, position_to: 5, qualification_type: 'direct', target_championship_id: 'barrage' }],
      { barrage: 'Barrage Ligue des Champions' },
    );
    expect(zones[5]).toEqual([
      { type: 'playoff', label: 'Qualification · Barrage Ligue des Champions' },
    ]);
  });
});

describe('buildStandingViews', () => {
  it('attache forme, clean sheets et zones à chaque ligne', () => {
    const games = [match('m1', 'a', 'b', 2, 0, { matchday: 1 })];
    const rows = buildStandingViews(standings, games, { 1: [{ type: 'direct', label: 'Qualification' }] });
    expect(rows[0].form).toEqual(['W']);
    expect(rows[0].cleanSheets).toBe(1);
    expect(rows[0].zones).toHaveLength(1);
    expect(rows[1].form).toEqual(['L']);
    expect(rows[2].zones).toEqual([]);
  });
});

describe('splitRounds', () => {
  it('regroupe par libellé et trie par journée', () => {
    const rounds = splitRounds([
      match('m3', 'a', 'b', null, null, { matchday: 3, roundLabel: 'Journée 3' }),
      match('m1', 'a', 'b', null, null, { matchday: 1, roundLabel: 'Journée 1' }),
      match('m2', 'a', 'b', null, null, { matchday: 2 }),
    ]);
    expect(rounds.map((round) => round.label)).toEqual(['Journée 1', 'Journée 2', 'Journée 3']);
  });
});

describe('buildSeasonSummary', () => {
  it('agrège buts, moyenne, nuls et plus large écart', () => {
    const summary = buildSeasonSummary([
      match('m1', 'a', 'b', 4, 0, { matchday: 1 }),
      match('m2', 'a', 'c', 1, 1, { matchday: 2 }),
      match('m3', 'b', 'c', null, null, { matchday: 3 }),
    ], 3);
    expect(summary.matchesPlayed).toBe(2);
    expect(summary.matchesScheduled).toBe(1);
    expect(summary.goals).toBe(6);
    expect(summary.goalsPerMatch).toBe(3);
    expect(summary.drawRate).toBe(50);
    expect(summary.currentMatchday).toBe(2);
    expect(summary.totalMatchdays).toBe(3);
    expect(summary.biggestWin?.margin).toBe(4);
  });

  it('reste neutre sans match', () => {
    const summary = buildSeasonSummary([], 0);
    expect(summary).toMatchObject({ matchesPlayed: 0, goals: 0, goalsPerMatch: 0, drawRate: 0, currentMatchday: null });
  });
});

describe('buildScorers / buildDefences', () => {
  it('classe les buteurs et écarte ceux qui n’ont pas marqué', () => {
    const scorers = buildScorers(standings);
    expect(scorers.map((row) => row.participationId)).toEqual(['a', 'b']);
    expect(scorers[0]).toMatchObject({ goals: 7, goalsPerMatch: 2.33 });
  });

  it('classe les défenses par buts encaissés', () => {
    const defences = buildDefences(standings);
    expect(defences.map((row) => row.participationId)).toEqual(['a', 'b']);
  });
});

describe('buildPhaseTables', () => {
  it('sépare les groupes quand ils existent', () => {
    const tables = buildPhaseTables(
      [{ id: 'ph1', name: 'Phase de groupes', ordinal: 1, phase_type: 'group' }],
      {
        ph1: [
          { ...standings[0], club_name: null, group_id: 'g1', group_name: 'Groupe A' },
          { ...standings[1], club_name: null, group_id: 'g2', group_name: 'Groupe B' },
        ],
      },
    );
    expect(tables[0].groups.map((group) => group.name)).toEqual(['Groupe A', 'Groupe B']);
  });
});

describe('nextMatches / recentResults', () => {
  it('trie les prochains matchs par date puis journée', () => {
    const games = [
      match('m1', 'a', 'b', null, null, { matchday: 2 }),
      match('m2', 'a', 'b', null, null, { matchday: 1, scheduledAt: '2027-01-05T18:00:00Z' }),
      match('m3', 'a', 'b', 1, 0, { matchday: 1 }),
    ];
    expect(nextMatches(games).map((game) => game.id)).toEqual(['m2', 'm1']);
  });

  it('renvoie les résultats les plus récents', () => {
    const games = [
      match('m1', 'a', 'b', 1, 0, { matchday: 1 }),
      match('m2', 'a', 'b', 2, 2, { matchday: 2 }),
      match('m3', 'a', 'b', null, null, { matchday: 3 }),
    ];
    expect(recentResults(games).map((game) => game.id)).toEqual(['m2', 'm1']);
  });
});

describe('filterMatches', () => {
  const games = [
    match('m1', 'a', 'b', 2, 1, { matchday: 1 }),
    match('m2', 'a', 'c', null, null, { matchday: 2 }),
    match('m3', 'b', 'c', null, null, { matchday: 2, status: 'cancelled' }),
  ];

  it('filtre par portée', () => {
    expect(filterMatches(games, { scope: 'results', matchday: null, teamId: null }).map((g) => g.id)).toEqual(['m1']);
    expect(filterMatches(games, { scope: 'upcoming', matchday: null, teamId: null }).map((g) => g.id)).toEqual(['m2']);
    expect(filterMatches(games, { scope: 'all', matchday: null, teamId: null })).toHaveLength(3);
  });

  it('filtre par journée et par équipe', () => {
    expect(filterMatches(games, { scope: 'all', matchday: 2, teamId: null }).map((g) => g.id)).toEqual(['m2', 'm3']);
    expect(filterMatches(games, { scope: 'all', matchday: null, teamId: 'c' }).map((g) => g.id)).toEqual(['m2', 'm3']);
    expect(filterMatches(games, { scope: 'all', matchday: 1, teamId: 'c' })).toHaveLength(0);
  });

  it('liste les journées triées', () => {
    expect(matchdaysOf(games)).toEqual([1, 2]);
  });
});

describe('applyLeagueZones', () => {
  it('met le champion en or, la qualification LDC de 2 à 4 et garde le barrage', () => {
    const zones = applyLeagueZones(
      { 5: [{ type: 'playoff', label: 'Barrage · CSFMMPH Ligue des Champions' }] },
      { participants: 8 },
    );
    expect(zones[1].map((zone) => zone.type)).toEqual(['champion']);
    expect(zones[2][0].type).toBe('direct');
    expect(zones[4][0].type).toBe('direct');
    expect(zones[5][0].type).toBe('playoff');
    expect(zones[6]).toBeUndefined();
  });

  it('borne la qualification directe au nombre de participants', () => {
    const zones = applyLeagueZones({}, { participants: 3 });
    expect(zones[3][0].type).toBe('direct');
    expect(zones[4]).toBeUndefined();
  });

  it('ne décore pas une compétition continentale', () => {
    expect(applyLeagueZones({}, { participants: 8, continental: true })).toEqual({});
  });
});

describe('lineupMatchday', () => {
  const day1 = [
    match('d1m1', 'a', 'b', 3, 0, { matchday: 1 }),
    match('d1m2', 'a', 'c', 1, 1, { matchday: 1 }),
  ];
  const day2 = [
    match('d2m1', 'a', 'c', 0, 2, { matchday: 2 }),
    match('d2m2', 'b', 'c', null, null, { matchday: 2 }),
  ];

  it('suit la journée en cours', () => {
    expect(lineupMatchday([...day1, ...day2])).toBe(2);
  });

  it('retient la dernière journée quand tout est terminé', () => {
    expect(lineupMatchday(day1)).toBe(1);
  });

  it('renvoie null sans journée', () => {
    expect(lineupMatchday([])).toBeNull();
  });
});

describe('finishedMatchdays', () => {
  it('ne retient que les journées dont tous les matchs sont comptés, la plus récente d’abord', () => {
    const matches = [
      match('d1m1', 'a', 'b', 3, 0, { matchday: 1 }),
      match('d2m1', 'a', 'c', 2, 0, { matchday: 2 }),
      match('d2m2', 'b', 'c', 1, 1, { matchday: 2 }),
      match('d3m1', 'a', 'b', 1, 0, { matchday: 3 }),
      match('d3m2', 'b', 'c', null, null, { matchday: 3 }),
    ];
    expect(finishedMatchdays(matches)).toEqual([2, 1]);
  });

  it('ignore les matchs annulés et les rencontres sans journée', () => {
    const matches = [
      match('d1m1', 'a', 'b', 3, 0, { matchday: 1 }),
      match('d1m2', 'b', 'c', null, null, { matchday: 1, status: 'cancelled' }),
      match('ko', 'a', 'c', 2, 1),
    ];
    expect(finishedMatchdays(matches)).toEqual([1]);
  });
});

describe('buildLineupForMatchday', () => {
  it('rejoue le onze d’une journée terminée, sans les matchs de la suivante', () => {
    const matches = [
      match('d1m1', 'a', 'b', 3, 0, { matchday: 1 }),
      match('d2m1', 'a', 'c', 0, 2, { matchday: 2 }),
      match('d2m2', 'b', 'c', null, null, { matchday: 2 }),
    ];
    const first = buildLineupForMatchday(standings, matches, 1);
    expect(first.matchday).toBe(1);
    const ids = new Set(first.lineup.map((slot) => slot.player?.participationId).filter(Boolean));
    expect([...ids].sort()).toEqual(['a', 'b']);
  });
});

describe('buildMatchdayLineup', () => {
  it('ne garde que les joueurs de la journée en cours', () => {
    const matches = [
      match('d1m1', 'a', 'b', 3, 0, { matchday: 1 }),
      match('d2m1', 'a', 'c', 0, 2, { matchday: 2 }),
      match('d2m2', 'b', 'c', null, null, { matchday: 2 }),
    ];
    const { lineup, matchday } = buildMatchdayLineup(standings, matches);
    expect(matchday).toBe(2);
    const ids = new Set(lineup.map((slot) => slot.player?.participationId).filter(Boolean));
    expect([...ids].sort()).toEqual(['a', 'c']);
    expect(lineup.filter((slot) => slot.player === null)).toHaveLength(5);
  });

  it('vide le onze quand la nouvelle journée n’a pas encore de résultat', () => {
    const matches = [
      match('d1m1', 'a', 'b', 3, 0, { matchday: 1 }),
      match('d2m1', 'a', 'c', null, null, { matchday: 2 }),
    ];
    const { lineup, matchday } = buildMatchdayLineup(standings, matches);
    expect(matchday).toBe(2);
    expect(lineup.every((slot) => slot.player === null)).toBe(true);
  });
});

describe('buildLineup', () => {
  it('place le joueur qui encaisse le moins dans les buts', () => {
    const lineup = buildLineup(standings, []);
    expect(lineup).toHaveLength(11);
    const keeper = lineup.find((slot) => slot.role === 'GK');
    expect(keeper?.player?.participationId).toBe('a');
  });

  it('donne jusqu’à trois places au même joueur', () => {
    const lineup = buildLineup(standings, []);
    const counts = new Map<string, number>();
    for (const slot of lineup) {
      const id = slot.player?.participationId;
      if (!id) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect([...counts.values()]).toEqual([3, 3]);
  });

  it('remplit le onze quand l’effectif est réduit', () => {
    const lineup = buildLineup(standings, []);
    expect(lineup.filter((slot) => slot.player === null)).toHaveLength(5);
  });

  it('répartit deux à trois places par joueur sur un effectif complet', () => {
    const roster: CsfStandingRow[] = ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({
      position: index + 1, participation_id: id, member_id: `m${id}`, nickname: id.toUpperCase(),
      community_code: `CSF-${id}`, display_name: null, logo_path: null, club_name: null,
      played: 4, wins: 4 - index, draws: 0, losses: index, goals_for: 8 - index, goals_against: index,
      goal_diff: 8 - index * 2, points: 12 - index * 3, h2h_points: 0,
    }));
    const lineup = buildLineup(roster, []);
    expect(lineup.filter((slot) => slot.player === null)).toHaveLength(0);
    const counts = new Map<string, number>();
    for (const slot of lineup) {
      const id = slot.player?.participationId;
      if (!id) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect(counts.size).toBe(5);
    for (const value of counts.values()) {
      expect(value).toBeGreaterThanOrEqual(2);
      expect(value).toBeLessThanOrEqual(3);
    }
  });

  it('ignore les joueurs qui n’ont pas encore joué', () => {
    const lineup = buildLineup(standings, []);
    expect(lineup.some((slot) => slot.player?.participationId === 'c')).toBe(false);
  });

  it('donne une note entre 3 et 10', () => {
    const lineup = buildLineup(standings, []);
    for (const slot of lineup) {
      if (!slot.player) continue;
      expect(slot.player.rating).toBeGreaterThanOrEqual(3);
      expect(slot.player.rating).toBeLessThanOrEqual(10);
    }
  });

  it('renvoie onze postes vides sans participant', () => {
    const lineup = buildLineup([], []);
    expect(lineup).toHaveLength(11);
    expect(lineup.every((slot) => slot.player === null)).toBe(true);
  });
});
