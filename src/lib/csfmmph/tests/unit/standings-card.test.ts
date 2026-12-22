import {
  bracketCardHeight,
  groupCardHeight,
  groupsCardHeight,
  standingsCardBracket,
  standingsCardFilename,
  standingsCardGroups,
  standingsCardHeight,
  standingsCardPath,
  standingsCardRows,
  standingsCardSummary,
  standingsCardVariant,
} from '../../standings-card';
import type { ChampionshipMatch, PhaseTableView, StandingRowView } from '../../championship-view';
import type { CsfPhaseStandingRow } from '../../types';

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

function phaseRow(overrides: Partial<CsfPhaseStandingRow>): CsfPhaseStandingRow {
  return {
    position: 1,
    participation_id: 'p1',
    member_id: 'm1',
    nickname: 'DARK_K',
    community_code: 'CSF-000010',
    display_name: null,
    logo_path: null,
    club_name: 'Nottingham Forest',
    group_id: 'g-a',
    group_name: 'Groupe A',
    played: 2,
    wins: 2,
    draws: 0,
    losses: 0,
    goals_for: 5,
    goals_against: 1,
    goal_diff: 4,
    points: 6,
    h2h_points: 0,
    ...overrides,
  };
}

function phaseTable(): PhaseTableView {
  const rowsA = [
    phaseRow({ position: 1, participation_id: 'a1', nickname: 'DARK_K' }),
    phaseRow({ position: 2, participation_id: 'a2', nickname: 'KEIZER', goal_diff: 2 }),
    phaseRow({ position: 3, participation_id: 'a3', nickname: 'Paplenyen', goal_diff: 0, points: 3 }),
    phaseRow({ position: 4, participation_id: 'a4', nickname: 'SAMUEL-PRIME', goal_diff: -6, points: 0 }),
  ];
  const rowsB = [
    phaseRow({ position: 1, participation_id: 'b1', nickname: 'Brian07', group_id: 'g-b', group_name: 'Groupe B' }),
    phaseRow({ position: 2, participation_id: 'b2', nickname: 'RMD', group_id: 'g-b', group_name: 'Groupe B' }),
    phaseRow({ position: 3, participation_id: 'b3', nickname: 'HUIKLOM', group_id: 'g-b', group_name: 'Groupe B', points: 2 }),
    phaseRow({ position: 4, participation_id: 'b4', nickname: 'Derby03', group_id: 'g-b', group_name: 'Groupe B', points: 0 }),
  ];
  return {
    phaseId: 'phase-1',
    phaseName: 'Phase de groupes',
    ordinal: 1,
    phaseType: 'group',
    qualifiersPerGroup: 2,
    bestThirds: 1,
    groups: [
      { name: 'Groupe A', rows: rowsA, qualifiedIds: ['a1', 'a2'] },
      { name: 'Groupe B', rows: rowsB, qualifiedIds: ['b1', 'b2'] },
    ],
    bestThirdsTable: [
      { ...rowsA[2], qualified: true },
      { ...rowsB[2], qualified: false },
    ],
  };
}

function match(overrides: Partial<ChampionshipMatch>): ChampionshipMatch {
  return {
    id: 'm1',
    matchday: null,
    roundLabel: 'Huitièmes de finale',
    stage: 'knockout',
    groupName: null,
    status: 'validated',
    scheduledAt: null,
    leg: 1,
    bracketSlot: 1,
    home: { participationId: 'a1', name: 'DARK_K', nickname: 'DARK_K', code: 'CSF-000010', clubName: null, logoPath: null },
    away: { participationId: 'a2', name: 'KEIZER', nickname: 'KEIZER', code: 'CSF-000011', clubName: null, logoPath: null },
    homeScore: 2,
    awayScore: 1,
    homePenalties: null,
    awayPenalties: null,
    counted: true,
    stats: null,
    ...overrides,
  };
}

describe('carte des poules', () => {
  it('reprend les poules, le club et le signe de la différence', () => {
    const groups = standingsCardGroups([phaseTable()]);
    expect(groups).not.toBeNull();
    expect(groups?.phaseName).toBe('Phase de groupes');
    expect(groups?.groups.map((group) => group.name)).toEqual(['Groupe A', 'Groupe B']);
    expect(groups?.groups[0].rows[0]).toMatchObject({
      position: 1,
      name: 'DARK_K',
      club: 'Nottingham Forest',
      played: 2,
      diff: '+4',
      points: 6,
      status: 'qualified',
    });
    expect(groups?.groups[0].rows[3].diff).toBe('-6');
  });

  it('distingue qualifié direct, repêché et éliminé', () => {
    const groups = standingsCardGroups([phaseTable()]);
    const statuses = groups?.groups.map((group) => group.rows.map((row) => row.status));
    expect(statuses?.[0]).toEqual(['qualified', 'qualified', 'rescued', 'out']);
    expect(statuses?.[1]).toEqual(['qualified', 'qualified', 'out', 'out']);
  });

  it('ignore une phase sans poule nommée', () => {
    const league = phaseTable();
    expect(standingsCardGroups([{
      ...league,
      groups: [{ name: null, rows: league.groups[0].rows, qualifiedIds: [] }],
    }])).toBeNull();
  });

  it('grandit avec les lignes : six poules de quatre tiennent sans coupe', () => {
    const groups = standingsCardGroups([phaseTable()]);
    const six = Array.from({ length: 6 }, (_, index) => groups!.groups[index % 2]);
    expect(groupsCardHeight(six)).toBeGreaterThan(groupsCardHeight(groups!.groups));
    expect(groupCardHeight(4)).toBeGreaterThan(groupCardHeight(2));
    expect(groupsCardHeight(six)).toBeGreaterThan(1200);
  });
});

describe('carte du tableau final', () => {
  it('cumule les deux manches', () => {
    const rounds = standingsCardBracket([
      match({ id: 'aller', leg: 1, bracketSlot: 1, homeScore: 2, awayScore: 1 }),
      match({ id: 'retour', leg: 2, bracketSlot: 1, home: match({}).away, away: match({}).home, homeScore: 0, awayScore: 1 }),
    ]);
    expect(rounds).toHaveLength(1);
    const [tie] = rounds[0].ties;
    expect(tie.twoLegged).toBe(true);
    expect(tie.home).toMatchObject({ name: 'DARK_K', score: 3 });
    expect(tie.away).toMatchObject({ name: 'KEIZER', score: 1 });
  });

  it('garde le score du match unique et ses tirs au but', () => {
    const rounds = standingsCardBracket([
      match({ roundLabel: 'Finale', bracketSlot: 1, homeScore: 1, awayScore: 1, homePenalties: 4, awayPenalties: 5 }),
    ]);
    const [tie] = rounds[0].ties;
    expect(tie.twoLegged).toBe(false);
    expect(tie.home).toMatchObject({ score: 1, penalties: 4 });
    expect(tie.away).toMatchObject({ score: 1, penalties: 5 });
  });

  it('affiche « À déterminer » et un score vide avant le match', () => {
    const rounds = standingsCardBracket([
      match({ status: 'scheduled', homeScore: null, awayScore: null, away: null }),
    ]);
    const [tie] = rounds[0].ties;
    expect(tie.home).toMatchObject({ name: 'DARK_K', score: null, winner: false });
    expect(tie.away).toMatchObject({ name: 'À déterminer', pending: true });
  });

  it('ordonne les colonnes du premier tour vers la finale', () => {
    const rounds = standingsCardBracket([
      match({ id: 'f', roundLabel: 'Finale', bracketSlot: 1 }),
      match({ id: 'h', roundLabel: 'Huitièmes de finale', bracketSlot: 4 }),
      match({ id: 'q', roundLabel: 'Quarts de finale', bracketSlot: 2 }),
    ]);
    expect(rounds.map((round) => round.label)).toEqual([
      'Huitièmes de finale',
      'Quarts de finale',
      'Finale',
    ]);
    expect(bracketCardHeight(rounds)).toBe(bracketCardHeight([rounds[0]]));
    expect(bracketCardHeight([{ label: 'Huitièmes', ties: rounds[0].ties.concat(rounds[0].ties) }]))
      .toBeGreaterThan(bracketCardHeight(rounds));
  });

  it('ignore la phase de groupes', () => {
    expect(standingsCardBracket([match({ stage: 'group' })])).toHaveLength(0);
  });
});

describe('choix de la carte', () => {
  it('suit la phase : tableau final, puis poules, puis classement', () => {
    const phases = [phaseTable()];
    expect(standingsCardVariant({ phases, matches: [match({})] })).toBe('bracket');
    expect(standingsCardVariant({ phases, matches: [match({ stage: 'group' })] })).toBe('groups');
    expect(standingsCardVariant({ phases: [], matches: [] })).toBe('table');
  });

  it('nomme l’URL et le fichier selon la vue', () => {
    expect(standingsCardPath({ slug: 'csfmmph-ldc', seasonId: 's1' })).toBe(
      '/api/csfmmph/standings-card?slug=csfmmph-ldc&season=s1',
    );
    expect(standingsCardPath({ slug: 'csfmmph-ldc', seasonId: 's1', view: 'groups', version: 7 })).toBe(
      '/api/csfmmph/standings-card?slug=csfmmph-ldc&season=s1&view=groups&v=7',
    );
    expect(standingsCardFilename({ slug: 'csfmmph-ldc', seasonLabel: 'Saison 2026-2027', view: 'bracket' })).toBe(
      'csfmmph-csfmmph-ldc-saison-2026-2027-tableau-final.png',
    );
    expect(standingsCardFilename({ slug: 'csfmmph-ldc', seasonLabel: null, view: 'groups' })).toBe(
      'csfmmph-csfmmph-ldc-poules.png',
    );
  });
});
