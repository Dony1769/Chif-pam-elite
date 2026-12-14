import { championsLeaguePlan, CHAMPIONS_LEAGUE } from '../../cycle';
import { groupPhaseConfig } from '../../formats';
import {
  bestPlacedAcrossGroups, buildFixtures, groupKnockoutFixtures, groupStage, groupTables,
  type GroupResultInput,
} from '../../fixtures';
import { bracketRounds, bracketTies, type ChampionshipMatch } from '../../championship-view';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

function groupOf(index: number) {
  return `Groupe ${String.fromCharCode(65 + index)}`;
}

/** 6 groupes de 4 : le plus petit indice gagne toujours 1-0. */
function leagueResults(groups = 6, size = 4): GroupResultInput[] {
  const results: GroupResultInput[] = [];
  for (let group = 0; group < groups; group += 1) {
    for (let a = 0; a < size; a += 1) {
      for (let b = a + 1; b < size; b += 1) {
        const home = `p${group * size + a + 1}`;
        const away = `p${group * size + b + 1}`;
        results.push({ group_name: groupOf(group), home_participation_id: home, away_participation_id: away, home_score: 1, away_score: 0 });
      }
    }
  }
  return results;
}

describe('plan de la Ligue des Champions', () => {
  const plan = championsLeaguePlan();

  it('décrit 24 équipes, 6 groupes de 4 et 16 qualifiés', () => {
    const config = groupPhaseConfig(plan);
    expect(CHAMPIONS_LEAGUE.teams).toBe(24);
    expect(config.groups).toBe(6);
    expect(config.qualifiersPerGroup).toBe(2);
    expect(config.bestThirds).toBe(4);
    expect(config.doubleRound).toBe(true);
    expect(config.groups * config.qualifiersPerGroup + config.bestThirds).toBe(CHAMPIONS_LEAGUE.knockoutSize);
    expect(config.knockout?.code).toBe('phase_finale');
  });

  it('applique l’ordre officiel de départage', () => {
    expect(plan.tiebreakers).toEqual([
      'points', 'h2h', 'h2h_diff', 'goal_diff', 'wins', 'goals_for', 'fewest_conceded',
    ]);
  });
});

describe('phase de groupes de la Ligue des Champions', () => {
  it('répartit 24 équipes en 6 groupes de 4, aller-retour', () => {
    const fixtures = buildFixtures('groups_knockout', ids(24), championsLeaguePlan());
    expect(fixtures).toHaveLength(72);
    const groups = new Set(fixtures.map((fixture) => fixture.group_name));
    expect(groups.size).toBe(6);
    for (const group of groups) {
      const players = new Set(
        fixtures.filter((fixture) => fixture.group_name === group)
          .flatMap((fixture) => [fixture.home_participation_id, fixture.away_participation_id]),
      );
      expect(players.size).toBe(4);
    }
  });

  it('génère 12 matchs par groupe en aller-retour', () => {
    expect(groupStage(ids(24), 6, true).filter((fixture) => fixture.group_name === 'Groupe A')).toHaveLength(12);
  });
});

describe('qualification vers les huitièmes', () => {
  it('retenit 12 qualifiés directs et 4 meilleurs troisièmes', () => {
    const results = leagueResults();
    const tables = groupTables(results);
    expect(tables).toHaveLength(6);
    expect(bestPlacedAcrossGroups(results, 2)).toHaveLength(6);

    const fixtures = groupKnockoutFixtures(results, 2, { win: 3, draw: 1, loss: 0 }, 4);
    const roundOf16 = fixtures.filter((fixture) => fixture.round_label === 'Huitièmes de finale');
    expect(roundOf16).toHaveLength(8);
    expect(fixtures).toHaveLength(15);

    const qualified = new Set(
      roundOf16.flatMap((fixture) => [fixture.home_participation_id, fixture.away_participation_id]),
    );
    expect(qualified.size).toBe(16);
    // Les troisièmes de A à D passent, ceux de E et F restent dehors.
    for (const index of [0, 1, 2, 3]) {
      expect(qualified.has(`p${index * 4 + 3}`)).toBe(true);
    }
    for (const index of [4, 5]) {
      expect(qualified.has(`p${index * 4 + 3}`)).toBe(false);
    }
  });

  it('croise les groupes au premier tour', () => {
    const fixtures = groupKnockoutFixtures(leagueResults(), 2, { win: 3, draw: 1, loss: 0 }, 4);
    const byId = new Map(groupTables(leagueResults()).flatMap((table) => table.rows.map((row) => [row.id, table.group])));
    for (const fixture of fixtures.filter((entry) => entry.round_label === 'Huitièmes de finale')) {
      const home = fixture.home_participation_id as string;
      const away = fixture.away_participation_id as string;
      expect(byId.get(home)).not.toBe(byId.get(away));
    }
  });
});

describe('départage', () => {
  it('donne la priorité à la confrontation directe', () => {
    // p1 et p2 terminent à 6 points ; p2 gagne 3-0 mais p1 gagne le duel 1-0
    // et possède une moins bonne différence de buts globale.
    const results: GroupResultInput[] = [
      { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p2', home_score: 1, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p3', home_score: 0, away_score: 1 },
      { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p4', home_score: 0, away_score: 1 },
      { group_name: 'Groupe A', home_participation_id: 'p2', away_participation_id: 'p3', home_score: 3, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p2', away_participation_id: 'p4', home_score: 3, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p3', away_participation_id: 'p4', home_score: 1, away_score: 1 },
    ];
    const [table] = groupTables(results);
    const points = new Map(table.rows.map((row) => [row.id, row.points]));
    expect(points.get('p1')).toBe(3);
    expect(points.get('p2')).toBe(6);
    // p2 devant p1 malgré la défaite directe : 6 points contre 3.
    expect(table.rows[0].id).toBe('p2');

    const tied: GroupResultInput[] = [
      { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p2', home_score: 1, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p3', home_score: 0, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p2', away_participation_id: 'p3', home_score: 4, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p1', away_participation_id: 'p4', home_score: 0, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p2', away_participation_id: 'p4', home_score: 0, away_score: 0 },
      { group_name: 'Groupe A', home_participation_id: 'p3', away_participation_id: 'p4', home_score: 0, away_score: 0 },
    ];
    const [tiedTable] = groupTables(tied);
    // p1 et p2 à 5 points : p1 gagne la confrontation directe 1-0.
    expect(tiedTable.rows[0].id).toBe('p1');
    expect(tiedTable.rows[1].id).toBe('p2');
  });
});

describe('tableau final', () => {
  const tie = (id: string, label: string, slot: number): ChampionshipMatch => ({
    id,
    matchday: null,
    roundLabel: label,
    stage: 'knockout',
    groupName: null,
    status: 'scheduled',
    scheduledAt: null,
    leg: 1,
    bracketSlot: slot,
    home: null,
    away: null,
    homeScore: null,
    awayScore: null,
    homePenalties: null,
    awayPenalties: null,
    counted: false,
  });

  it('ordonne les colonnes du premier tour vers la finale', () => {
    const matches = [
      tie('f', 'Finale', 1),
      tie('sf2', 'Demi-finales', 3),
      tie('sf1', 'Demi-finales', 2),
      tie('qf3', 'Quarts de finale', 6),
      tie('qf1', 'Quarts de finale', 4),
      tie('r16a', 'Huitièmes de finale', 9),
      tie('r16b', 'Huitièmes de finale', 8),
    ];
    const rounds = bracketRounds(matches);
    expect(rounds.map((round) => round.label)).toEqual([
      'Huitièmes de finale',
      'Quarts de finale',
      'Demi-finales',
      'Finale',
    ]);
    expect(rounds[0].matches.map((match) => match.id)).toEqual(['r16b', 'r16a']);
    expect(rounds[1].matches.map((match) => match.id)).toEqual(['qf1', 'qf3']);
    expect(rounds[2].matches.map((match) => match.id)).toEqual(['sf1', 'sf2']);
  });

  it('ignore les matchs de groupe', () => {
    const group: ChampionshipMatch = { ...tie('g1', 'Groupe A', 0), stage: 'group', groupName: 'A' };
    expect(bracketRounds([group])).toHaveLength(0);
  });
});

describe('confrontations à double manche', () => {
  const side = (id: string) => ({
    participationId: id,
    name: id.toUpperCase(),
    nickname: id,
    code: id,
    clubName: null,
    logoPath: null,
  });

  const leg = (
    id: string,
    legNumber: number,
    home: string,
    away: string,
    homeScore: number | null,
    awayScore: number | null,
    slot = 2,
  ): ChampionshipMatch => ({
    id,
    matchday: null,
    roundLabel: legNumber === 2 ? 'Demi-finales (retour)' : 'Demi-finales',
    stage: 'knockout',
    groupName: null,
    status: homeScore === null ? 'scheduled' : 'validated',
    scheduledAt: null,
    leg: legNumber,
    bracketSlot: slot,
    home: side(home),
    away: side(away),
    homeScore,
    awayScore,
    homePenalties: null,
    awayPenalties: null,
    counted: homeScore !== null,
  });

  it('regroupe les manches et calcule le cumul', () => {
    const ties = bracketTies([
      leg('a1', 1, 'p1', 'p2', 2, 0),
      leg('a2', 2, 'p2', 'p1', 1, 1),
    ]);
    expect(ties).toHaveLength(1);
    expect(ties[0].legs.map((match) => match.leg)).toEqual([1, 2]);
    expect(ties[0].aggregate).toEqual({ home: 3, away: 1 });
    expect(ties[0].winnerId).toBe('p1');
    expect(ties[0].hasAppui).toBe(false);
  });

  it('déclare la confrontation indécise quand le cumul est à égalité', () => {
    const ties = bracketTies([
      leg('a1', 1, 'p1', 'p2', 1, 1),
      leg('a2', 2, 'p2', 'p1', 2, 2),
    ]);
    expect(ties[0].aggregate).toEqual({ home: 3, away: 3 });
    expect(ties[0].winnerId).toBeNull();
    expect(ties[0].hasAppui).toBe(false);
  });

  it('affiche le match d\'appui seulement quand il existe', () => {
    const without = bracketTies([
      leg('a1', 1, 'p1', 'p2', 1, 1),
      leg('a2', 2, 'p2', 'p1', 1, 1),
    ]);
    expect(without[0].legs).toHaveLength(2);

    const withAppui = bracketTies([
      leg('a1', 1, 'p1', 'p2', 1, 1),
      leg('a2', 2, 'p2', 'p1', 1, 1),
      leg('a3', 3, 'p1', 'p2', 3, 1),
    ]);
    expect(withAppui[0].legs).toHaveLength(3);
    expect(withAppui[0].hasAppui).toBe(true);
    // Le cumul reste celui des deux manches, l'appui départage à lui seul.
    expect(withAppui[0].aggregate).toEqual({ home: 2, away: 2 });
    expect(withAppui[0].winnerId).toBe('p1');
  });

  it('laisse la finale en match unique', () => {
    const ties = bracketTies([leg('f1', 1, 'p1', 'p2', 2, 1, 1)]);
    expect(ties[0].legs).toHaveLength(1);
    expect(ties[0].aggregate).toBeNull();
    expect(ties[0].hasAppui).toBe(false);
  });
});
