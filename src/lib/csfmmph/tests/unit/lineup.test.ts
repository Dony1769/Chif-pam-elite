import {
  BENCH_SIZE,
  buildBench,
  buildCombinedXi,
  buildXi,
  buildXiFromMatches,
  lineupCandidates,
  playerKey,
  ratedMatchesOf,
  type LineupCandidate,
} from '@/lib/csfmmph/lineup';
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

/** Profil brut : seuls la note et les trois axes décident du poste. */
function profile(
  id: string,
  summary: Pick<LineupCandidate['summary'], 'average' | 'attack' | 'control' | 'defence'>,
): LineupCandidate {
  return {
    participationId: id,
    memberId: null,
    name: id.toUpperCase(),
    code: `CSF-${id}`,
    clubName: null,
    logoPath: null,
    goals: 0,
    conceded: 0,
    cleanSheets: 0,
    summary: {
      participationId: id,
      matches: 3,
      ratedMatches: 3,
      statsMatches: 3,
      rawAverage: summary.average,
      confidence: 0.3,
      coverage: 1,
      goalsPerMatch: 1,
      concededPerMatch: 1,
      cleanSheetRate: 0.33,
      shotsOnTargetPerMatch: 4,
      possession: 50,
      passAccuracy: 75,
      wins: 1,
      draws: 1,
      losses: 1,
      ...summary,
    },
  };
}

/** Profil type d'une ligne, pour qu'un joueur rejoigne bien le poste voulu. */
const LINE_PROFILE = {
  GK: { attack: 0.1, control: 0.2, defence: 0.95 },
  DEF: { attack: 0.3, control: 0.8, defence: 0.95 },
  MID: { attack: 0.3, control: 0.95, defence: 0.3 },
  ATT: { attack: 0.95, control: 0.3, defence: 0.3 },
} as const;

function line(
  prefix: string,
  role: keyof typeof LINE_PROFILE,
  count: number,
  average: number,
): LineupCandidate[] {
  return Array.from({ length: count }, (_, index) => profile(`${prefix}-${role}${index}`, {
    average: average - index * 0.05,
    ...LINE_PROFILE[role],
  }));
}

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

describe('un membre, plusieurs participations', () => {
  const side = (participationId: string, memberId: string, nickname: string) => ({
    participationId,
    memberId,
    name: nickname,
    nickname,
    code: `CSF-${memberId}`,
    clubName: null,
    logoPath: null,
  });

  const leagueMatch = (id: string, homeScore: number, awayScore: number): ChampionshipMatch => match({
    id,
    home: side('p-league', 'M1', 'RMD'),
    away: side('p-rival', 'M2', 'Rival'),
    homeScore,
    awayScore,
  });

  const cupMatch = (id: string, homeScore: number, awayScore: number): ChampionshipMatch => match({
    id,
    home: side('p-cup', 'M1', 'RMD'),
    away: side('p-cup-rival', 'M3', 'Rival'),
    homeScore,
    awayScore,
  });

  it('additionne les matchs de la ligue et de la Ligue des Champions', () => {
    const candidates = lineupCandidates([
      leagueMatch('l1', 2, 0),
      leagueMatch('l2', 1, 0),
      leagueMatch('l3', 3, 1),
      cupMatch('c1', 0, 1),
    ]);
    const rmd = candidates.filter((candidate) => candidate.memberId === 'M1');
    expect(rmd).toHaveLength(1);
    expect(rmd[0].summary.matches).toBe(4);
    // La fiche retenue est celle où il a joué le plus de matchs.
    expect(rmd[0].participationId).toBe('p-league');
    expect(rmd[0].summary.ratedMatches).toBe(4);
  });

  it('pondère chaque match selon son championnat', () => {
    const weighted = lineupCandidates([
      leagueMatch('l1', 2, 0),
      leagueMatch('l2', 1, 0),
      leagueMatch('l3', 3, 1),
      { ...cupMatch('w1', 0, 4), weight: 0.1 },
    ]).find((candidate) => candidate.memberId === 'M1');
    const plain = lineupCandidates([
      leagueMatch('l1', 2, 0),
      leagueMatch('l2', 1, 0),
      leagueMatch('l3', 3, 1),
      cupMatch('w1', 0, 4),
    ]).find((candidate) => candidate.memberId === 'M1');
    expect(weighted && plain).toBeTruthy();
    expect(weighted!.summary.average).toBeGreaterThan(plain!.summary.average);
  });

  it('donne la même clé au joueur quelle que soit sa participation', () => {
    expect(playerKey({ memberId: 'M1', participationId: 'p-league' }))
      .toBe(playerKey({ memberId: 'M1', participationId: 'p-cup' }));
    expect(playerKey({ memberId: null, participationId: 'p1' })).toBe('p1');
  });

  it('ne met pas au banc un titulaire qui porte une autre participation', () => {
    const bench = buildBench([
      { ...profile('p-cup', { average: 7.4, ...LINE_PROFILE.ATT }), memberId: 'M1' },
      { ...profile('p2', { average: 7.1, ...LINE_PROFILE.MID }), memberId: 'M2' },
      { ...profile('p3', { average: 6.9, ...LINE_PROFILE.DEF }), memberId: 'M3' },
    ], { minRating: 6, used: ['M1'] });
    const placed = bench.flatMap((slot) => (slot.player ? [slot.player.participationId] : []));
    expect(placed).not.toContain('p-cup');
    expect(placed).toEqual(expect.arrayContaining(['p2', 'p3']));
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

  it('sépare la fiche principale de la fiche toutes compétitions', () => {
    const team = (id: string) => ({
      participationId: id,
      name: id,
      nickname: id,
      code: id,
      clubName: null,
      logoPath: null,
    });
    const candidates = lineupCandidates([
      match({ id: 'main', main: true, home: team('both'), away: team('x'), homeScore: 3, awayScore: 0 }),
      match({ id: 'cup', main: false, home: team('both'), away: team('y'), homeScore: 0, awayScore: 1 }),
    ]);
    const both = candidates.find((candidate) => candidate.participationId === 'both');
    expect(both?.summary.matches).toBe(2);
    expect(both?.mainSummary?.matches).toBe(1);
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

describe('onze des ligues à dix', () => {
  const tenPlayers = () => [
    ...line('gk', 'GK', 1, 6.8),
    ...line('def', 'DEF', 4, 6.9),
    ...line('mid', 'MID', 3, 7),
    ...line('att', 'ATT', 2, 7.4),
  ];

  it('complète le onze en doublant le meilleur player', () => {
    const slots = buildXi(tenPlayers(), { maxPerPlayer: 2 });
    const placed = ids(slots).filter((id): id is string => id !== null);
    expect(placed).toHaveLength(11);
    expect(new Set(placed).size).toBe(10);
  });

  it('garde dix places quand la duplication est désactivée', () => {
    const slots = buildXi(tenPlayers());
    expect(slots.filter((slot) => slot.player)).toHaveLength(10);
  });

  it('ne duplique jamais un effectif de 24, même si la duplication est demandée', () => {
    const slots = buildXi([...tenPlayers(), ...line('extra', 'MID', 14, 6.5)], { maxPerPlayer: 2 });
    const placed = ids(slots).filter((id): id is string => id !== null);
    expect(placed).toHaveLength(11);
    expect(new Set(placed).size).toBe(placed.length);
  });
});

describe('poste de repli', () => {
  const specialist = (id: string, role: keyof typeof LINE_PROFILE, average: number) =>
    profile(id, { average, ...LINE_PROFILE[role] });

  /** Onze complet, plus un polyvalent barré à son meilleur poste. */
  function crowdedRoster(): LineupCandidate[] {
    return [
      specialist('gk', 'GK', 6.8),
      ...line('def', 'DEF', 4, 6.8),
      // Trois milieux devant lui : 7,5 · 7,4 · 7,25.
      profile('mid-a', { average: 7.5, attack: 0.3, control: 0.99, defence: 0.3 }),
      profile('mid-b', { average: 7.4, attack: 0.3, control: 0.99, defence: 0.3 }),
      profile('mid-c', { average: 7.25, attack: 0.3, control: 0.99, defence: 0.3 }),
      specialist('att-a', 'ATT', 6.4),
      specialist('att-b', 'ATT', 6.3),
      specialist('att-c', 'ATT', 6.2),
      // Milieu barré, mais meilleur attaquant que le troisième attaquant.
      profile('poly', { average: 6.9, attack: 0.9, control: 0.96, defence: 0.3 }),
    ];
  }

  it('fait jouer un remplaçant en puissance à un autre poste', () => {
    const slots = buildXi(crowdedRoster(), { minRating: 6 });
    const placed = slots.flatMap((slot) => (slot.player ? [`${slot.role}:${slot.player.participationId}`] : []));
    expect(placed).toContain('ATT:poly');
    // Le troisième attaquant, moins bon à ce poste, part au banc.
    expect(placed).not.toContain('ATT:att-c');
    expect(placed.filter((entry) => entry.startsWith('MID:'))).toHaveLength(3);
  });

  it('laisse au banc un remplaçant dominé partout', () => {
    // 6,1 et des axes moyens : il ne dépasse aucun titulaire, à aucun poste.
    const roster = [
      ...crowdedRoster(),
      profile('weak', { average: 6.1, attack: 0.5, control: 0.5, defence: 0.5 }),
    ];
    const slots = buildXi(roster, { minRating: 6 });
    const placed = slots.flatMap((slot) => (slot.player ? [`${slot.role}:${slot.player.participationId}`] : []));
    expect(placed).toHaveLength(11);
    expect(placed).not.toContain('MID:weak');
    expect(placed).not.toContain('ATT:weak');
  });

  it('donne la place de gardien au meilleur gardien, jamais à un joueur de champ', () => {
    const roster = [
      ...crowdedRoster(),
      // Deuxième gardien, bien mieux noté : il prend la place de gardien.
      profile('gk-b', { average: 7.6, attack: 0.2, control: 0.2, defence: 0.99 }),
    ];
    const slots = buildXi(roster, { minRating: 6 });
    const keepers = slots.filter((slot) => slot.role === 'GK' && slot.player);
    expect(keepers).toHaveLength(1);
    expect(keepers[0].player?.participationId).toBe('gk-b');
    expect(slots.some((slot) => slot.player?.participationId === 'gk')).toBe(false);
  });
});

describe('cascade des postes', () => {
  it('glisse un joueur barré à son meilleur poste vers son poste suivant', () => {
    // Quatre défenseurs occupent la ligne, trois milieux la leur, deux attaquants
    // la leur : le polyvalent, meilleur en défense, ne peut pas y entrer et
    // rejoint son deuxième poste au lieu de déloger un défenseur mieux noté.
    const roster = [
      ...line('def', 'DEF', 4, 7),
      ...line('mid', 'MID', 3, 7),
      ...line('att', 'ATT', 2, 7),
      profile('gk', { average: 7, ...LINE_PROFILE.GK }),
      profile('poly', { average: 6.6, attack: 0.85, control: 0.7, defence: 0.95 }),
    ];
    const slots = buildXi(roster, { minRating: 6 });
    const placed = slots.flatMap((slot) => (slot.player ? [`${slot.role}:${slot.player.participationId}`] : []));
    expect(placed).toContain('ATT:poly');
    expect(placed.filter((entry) => entry.startsWith('DEF:'))).toHaveLength(4);
    expect(placed.filter((entry) => entry.startsWith('DEF:'))).not.toContain('DEF:poly');
  });

  it('ne donne un poste qu’à défaut d’un concurrent mieux noté', () => {
    // Deux attaquants : le mieux noté garde la place, l'autre prend la suivante.
    // Aucun ne perd sa place devant une note inférieure.
    const strong = profile('strong', { average: 7.2, ...LINE_PROFILE.ATT });
    const weak = profile('weak', { average: 6.2, ...LINE_PROFILE.ATT });
    const slots = buildXi([strong, weak], { minRating: 6 });
    const attackers = slots
      .filter((slot) => slot.role === 'ATT' && slot.player)
      .map((slot) => slot.player?.participationId);
    expect(attackers).toEqual(['strong', 'weak']);
  });

  it('n’accorde qu’une place par joueur quand l’effectif est complet', () => {
    // Vingt-quatre players, comme la Ligue des Champions : même un joueur qui
    // domine tout ne prend pas deux postes.
    const roster = [
      ...line('def', 'DEF', 4, 7),
      ...line('mid', 'MID', 3, 7),
      ...line('att', 'ATT', 3, 7),
      profile('gk', { average: 7, ...LINE_PROFILE.GK }),
      ...line('extra', 'MID', 12, 6.5),
      profile('star', { average: 9.5, ...LINE_PROFILE.ATT }),
    ];
    const slots = buildXi(roster, { maxPerPlayer: 1, minRating: 6 });
    const placed = slots.flatMap((slot) => (slot.player ? [slot.player.participationId] : []));
    expect(new Set(placed).size).toBe(placed.length);
    expect(placed.filter((id) => id === 'star')).toHaveLength(1);
  });
});

describe('barème des postes', () => {
  it('fait passer la note avant la spécialité du poste', () => {
    // 6,0 taillé pour le milieu contre 6,6 plus équilibré : le second joue.
    const specialist = profile('specialist', { average: 6, attack: 0.1, control: 0.99, defence: 0.3 });
    const allround = profile('allround', { average: 6.6, attack: 0.5, control: 0.6, defence: 0.5 });
    const slots = buildXi([specialist, allround], { minRating: 6 });
    const mids = slots.filter((slot) => slot.role === 'MID' && slot.player).map((slot) => slot.player?.participationId);
    // Le premier poste de milieu est celui du passage « poste strict ».
    expect(mids[0]).toBe('allround');
  });

  it('garde le profil décisif à note égale', () => {
    const specialist = profile('specialist', { average: 6.5, attack: 0.2, control: 0.9, defence: 0.4 });
    const allround = profile('allround', { average: 6.5, attack: 0.4, control: 0.65, defence: 0.4 });
    const slots = buildXi([specialist, allround], { minRating: 6 });
    const mids = slots.filter((slot) => slot.role === 'MID' && slot.player).map((slot) => slot.player?.participationId);
    expect(mids[0]).toBe('specialist');
  });
});

describe('buildCombinedXi', () => {
  const league = (prefix: string, average: number): LineupCandidate[] => [
    ...line(prefix, 'GK', 1, average),
    ...line(prefix, 'DEF', 4, average - 0.1),
    ...line(prefix, 'MID', 3, average - 0.2),
    ...line(prefix, 'ATT', 3, average - 0.3),
  ];

  const placed = (slots: ReturnType<typeof buildCombinedXi>) =>
    slots.flatMap((slot) => (slot.player ? [slot.player.participationId] : []));

  it('compare chaque ligne entre les ligues', () => {
    const slots = buildCombinedXi([league('a', 6.2), league('b', 7)], { minRating: 6 });
    const names = slots.flatMap((slot) => (slot.player ? [slot.player.name] : []));
    expect(names).toHaveLength(11);
    expect(names.every((name) => name.startsWith('B-'))).toBe(true);
  });

  it('laisse une ligue occuper toute une ligne quand elle la domine', () => {
    const a = [
      ...line('a', 'GK', 1, 6.2),
      ...line('a', 'DEF', 4, 6.2),
      ...line('a', 'MID', 3, 6.2),
      ...line('a', 'ATT', 3, 6.9),
    ];
    const b = [
      ...line('b', 'GK', 1, 6.8),
      ...line('b', 'DEF', 4, 6.8),
      ...line('b', 'MID', 3, 6.8),
      ...line('b', 'ATT', 3, 6.2),
    ];
    const slots = buildCombinedXi([a, b], { minRating: 6 });
    const attackers = slots.filter((slot) => slot.role === 'ATT').map((slot) => slot.player?.name);
    expect(attackers).toEqual(['A-ATT0', 'A-ATT1', 'A-ATT2']);
    expect(slots.find((slot) => slot.role === 'GK')?.player?.name).toBe('B-GK0');
  });

  it('ne donne jamais deux places au même joueur', () => {
    const slots = buildCombinedXi([league('a', 7), league('b', 6.5)], { minRating: 6 });
    const filled = placed(slots);
    expect(new Set(filled).size).toBe(filled.length);
  });

  it('juge un player sur sa note de saison, pas sur sa meilleure compétition', () => {
    // M0 : 6,6 en ligue (3 matchs) et 7,6 en Ligue des Champions (1 match).
    // Sa note de saison vaut (6,6 × 3 + 7,6) / 4 = 6,85 — pas 7,6.
    const leagueA = [
      { ...profile('a-DEF0', { average: 6.6, ...LINE_PROFILE.DEF }), memberId: 'M0' },
      ...line('a', 'DEF', 3, 6.6),
    ];
    // 7,2 → 7,05 : tous devant la note de saison 6,85.
    const leagueB = line('b', 'DEF', 4, 7.2);
    const champions = [
      { ...profile('c-DEF0', { average: 7.6, ...LINE_PROFILE.DEF }), memberId: 'M0' },
      ...line('c', 'DEF', 3, 6.1),
    ];
    const overall = [
      { ...profile('a-DEF0', { average: 6.85, ...LINE_PROFILE.DEF }), memberId: 'M0' },
    ];

    const slots = buildCombinedXi([leagueA, leagueB, champions], { minRating: 6, overall });
    const defenders = slots.filter((slot) => slot.role === 'DEF' && slot.player);
    expect(defenders).toHaveLength(4);
    // Les quatre défenseurs de la ligue B (7,0) passent devant la note de saison 6,85.
    expect(defenders.every((slot) => slot.player?.name.startsWith('B-'))).toBe(true);
  });

  it('affiche la note de saison, jamais celle d’une seule compétition', () => {
    const leagueA = [
      { ...profile('a-DEF0', { average: 6.6, ...LINE_PROFILE.DEF }), memberId: 'M0' },
      ...line('a', 'DEF', 3, 6.1),
    ];
    const leagueB = line('b', 'DEF', 4, 6.5);
    const champions = [
      { ...profile('c-DEF0', { average: 7.6, ...LINE_PROFILE.DEF }), memberId: 'M0' },
    ];
    const overall = [
      { ...profile('a-DEF0', { average: 6.85, ...LINE_PROFILE.DEF }), memberId: 'M0' },
    ];

    const slots = buildCombinedXi([leagueA, leagueB, champions], { minRating: 6, overall });
    const first = slots.find((slot) => slot.role === 'DEF' && slot.player?.memberId === 'M0');
    expect(first?.player?.rating).toBe(6.85);
  });

  it('comble un poste libre avec le meilleur profil encore disponible', () => {
    // Le onze du championnat ne fournit que deux milieux : la troisième place
    // revient au meilleur milieu restant de la saison, pas à une case vide.
    const pool = [
      ...line('a', 'GK', 1, 6.8),
      ...line('a', 'DEF', 4, 6.8),
      ...line('a', 'MID', 2, 6.8),
      ...line('a', 'ATT', 3, 6.8),
    ];
    const overall = line('x', 'MID', 1, 6.4);
    const slots = buildCombinedXi([pool], { minRating: 6, overall });
    expect(slots.filter((slot) => slot.player)).toHaveLength(11);
    const mids = slots.filter((slot) => slot.role === 'MID').map((slot) => slot.player?.name);
    expect(mids).toContain('X-MID0');
  });

  it('ne place qu’une fois un player engagé dans deux compétitions', () => {
    // Le même membre porte une participation en ligue et une en Ligue des
    // Champions : son nom ne doit apparaître qu'une fois dans l'onze.
    const withMember = (pool: LineupCandidate[], memberId: string) => pool.map((candidate) => (
      candidate.participationId.endsWith('GK0') ? { ...candidate, memberId } : candidate
    ));
    const slots = buildCombinedXi([
      withMember(league('a', 6.6), 'M-GK'),
      withMember(league('ldc', 7.4), 'M-GK'),
    ], { minRating: 6 });
    const keepers = slots.filter((slot) => slot.role === 'GK' && slot.player);
    expect(keepers).toHaveLength(1);
    // La meilleure fiche des deux sert à la comparaison.
    expect(keepers[0].player?.participationId).toBe('ldc-GK0');
  });

  it('ne laisse pas le doublon d’une ligue déplacer un spécialiste', () => {
    // Dix joueurs : le onze de la ligue comble sa place vide avec son meilleur
    // player, qui apparaît deux fois. Le onze commun, lui, garde chacun à son
    // poste et laisse la place libre — les autres joueurs vont au banc.
    const a = [
      ...line('a', 'GK', 1, 7),
      ...line('a', 'DEF', 4, 7),
      ...line('a', 'MID', 3, 7),
      ...line('a', 'ATT', 2, 7),
    ];
    const leagueIds = buildXi(a, { maxPerPlayer: 2, minRating: 6 })
      .flatMap((slot) => (slot.player ? [slot.player.participationId] : []));
    expect(leagueIds).toHaveLength(11);
    expect(new Set(leagueIds).size).toBe(10);

    const slots = buildCombinedXi([a], { minRating: 6 });
    const filled = placed(slots);
    expect(new Set(filled).size).toBe(filled.length);
    expect(slots.find((slot) => slot.role === 'GK')?.player?.name).toBe('A-GK0');
    expect(slots.filter((slot) => slot.role === 'ATT' && slot.player)).toHaveLength(2);
    expect(filled).toHaveLength(10);
  });

  it('complète une ligne laissée vide par une autre ligue', () => {
    const partial = [...line('a', 'GK', 1, 6.4), ...line('a', 'ATT', 2, 6.4)];
    const slots = buildCombinedXi([partial, league('b', 6.8)], { minRating: 6 });
    expect(placed(slots)).toHaveLength(11);
    expect(slots.find((slot) => slot.role === 'GK')?.player?.name).toBe('B-GK0');
  });

  it('laisse les places libres quand aucune ligue ne fournit la ligne', () => {
    const slots = buildCombinedXi([line('a', 'ATT', 3, 7)], { minRating: 6 });
    expect(slots.filter((slot) => slot.player)).toHaveLength(3);
    expect(slots.filter((slot) => slot.role === 'DEF' && slot.player)).toHaveLength(0);
  });

  it('applique le seuil de 6 de moyenne', () => {
    const slots = buildCombinedXi([league('a', 5.5)], { minRating: 6 });
    expect(slots.every((slot) => slot.player === null)).toBe(true);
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

  it('propose toujours cinq places', () => {
    expect(buildBench(lineupCandidates(wideRoster()), { minRating: 6 })).toHaveLength(BENCH_SIZE);
    expect(buildBench([], { minRating: 6 })).toHaveLength(BENCH_SIZE);
  });

  it('remplit le banc quand l’effectif le permet', () => {
    const candidates = lineupCandidates(wideRoster());
    const xi = buildXi(candidates, { minRating: 6 });
    const bench = buildBench(candidates, { minRating: 6, used: xiIds(xi) });
    expect(bench.filter((slot) => slot.player)).toHaveLength(5);
  });

  it('classe les remplaçants par note, la meilleure d’abord', () => {
    const candidates = lineupCandidates(wideRoster());
    const xi = buildXi(candidates, { minRating: 6 });
    const bench = buildBench(candidates, { minRating: 6, used: xiIds(xi) });
    const notes = bench.flatMap((slot) => (slot.player ? [slot.player.rating] : []));
    expect(notes).toEqual([...notes].sort((left, right) => right - left));
  });

  it('ne réserve qu’une place de gardien, au meilleur gardien restant', () => {
    const bench = buildBench([
      profile('keeper-a', { average: 6.2, attack: 0.1, control: 0.2, defence: 0.95 }),
      profile('keeper-b', { average: 6.4, attack: 0.1, control: 0.2, defence: 0.8 }),
      profile('defender', { average: 6.1, attack: 0.5, control: 0.5, defence: 0.5 }),
    ], { minRating: 6 });

    const keepers = bench.filter((slot) => slot.role === 'GK' && slot.player);
    expect(keepers).toHaveLength(1);
    expect(keepers[0].player?.participationId).toBe('keeper-a');
    // Mieux noté, mais second gardien : il ne prend pas la place de gardien.
    // Il reste visible comme option de champ, à son meilleur poste de champ.
    const second = bench.find((slot) => slot.player?.participationId === 'keeper-b');
    expect(second?.role).toBe('DEF');
  });

  it('fait passer la note avant la place de gardien', () => {
    // Profil réel (RMD) : un club qui encaisse peu sans produire de jeu, gardien
    // et défenseur à égalité de score, face à un gardien de couverture.
    const bench = buildBench([
      profile('keeper', { average: 6, attack: 0.1, control: 0.2, defence: 0.95 }),
      profile('rmd', { average: 6.6, attack: 0.538, control: 0.5333333333333333, defence: 0.8 }),
      profile('mid', { average: 6.1, attack: 0.3, control: 0.9, defence: 0.3 }),
    ], { minRating: 6 });

    expect(bench[0].player?.participationId).toBe('rmd');
    expect(bench[0].role).toBe('DEF');
    expect(bench[0].label).toBe('Défenseur');
    expect(bench.findIndex((slot) => slot.role === 'GK')).toBeGreaterThan(0);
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
    expect(bench).toHaveLength(BENCH_SIZE);
    expect(bench.filter((slot) => slot.player).length).toBeLessThan(5);
  });
});
