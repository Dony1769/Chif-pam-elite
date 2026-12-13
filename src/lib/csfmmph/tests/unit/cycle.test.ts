import {
  BARRAGE,
  CYCLE_FORMATS,
  cycleFixtureKind,
  settingsFixtureKind,
  cyclePlan,
  cycleStage,
  findCycleChampionships,
  isChampionsLeague,
  isMainChampionship,
  isRosterComplete,
  isSeasonFinished,
  isSeasonFull,
  validateCycleConfig,
} from '../../cycle';

describe('cycle helpers', () => {
  it('exposes the five European formats with 18 or 20 players', () => {
    expect(CYCLE_FORMATS).toHaveLength(5);
    expect(CYCLE_FORMATS.map((format) => format.capacity)).toEqual([20, 20, 20, 18, 18]);
  });

  it('accepts a coherent qualification split', () => {
    expect(validateCycleConfig({ capacity: 18, direct: 4, playoff: 1 })).toBeNull();
    expect(validateCycleConfig({ capacity: 20, direct: 0, playoff: 1 })).toBeNull();
  });

  it('limite le barrage au 5e de chaque ligue', () => {
    expect(BARRAGE.teams).toBe(5);
    expect(BARRAGE.qualifiers).toBe(4);
  });

  it('rejects invalid capacities and splits', () => {
    expect(validateCycleConfig({ capacity: 1, direct: 1, playoff: 0 })).toContain('capacité');
    expect(validateCycleConfig({ capacity: 18, direct: 4, playoff: 2 })).toContain('barrage');
    expect(validateCycleConfig({ capacity: 18, direct: 17, playoff: 1 })).toContain('moins nombreux');
  });

  it('detects full rosters and finished seasons', () => {
    expect(isSeasonFull({ participants: 18, capacity: 18, matches: 0, closedMatches: 0 })).toBe(true);
    expect(isSeasonFull({ participants: 17, capacity: 18, matches: 0, closedMatches: 0 })).toBe(false);
    expect(isSeasonFinished({ participants: 18, capacity: 18, matches: 306, closedMatches: 306 })).toBe(true);
    expect(isSeasonFinished({ participants: 18, capacity: 18, matches: 306, closedMatches: 305 })).toBe(false);
  });

  it('ne déclenche le calendrier automatique que sur un effectif complet', () => {
    expect(isRosterComplete(18, 18)).toBe(true);
    expect(isRosterComplete(19, 18)).toBe(true);
    expect(isRosterComplete(6, 10)).toBe(false);
    expect(isRosterComplete(6, null)).toBe(false);
    expect(isRosterComplete(6, 0)).toBe(false);
    expect(isRosterComplete(2, 2)).toBe(true);
    expect(isRosterComplete(1, 1)).toBe(false);
  });

  it('réserve la génération automatique aux saisons de cycle', () => {
    expect(cycleFixtureKind({ cycle_kind: 'league_double' })).toBe('league_double');
    expect(cycleFixtureKind({ kind: 'custom', legacy_kind: 'league_double' })).toBeNull();
    expect(cycleFixtureKind({})).toBeNull();
    expect(cycleFixtureKind(null)).toBeNull();
  });

  it('privilégie cycle_kind, seul champ non réécrit par la RPC de création', () => {
    expect(settingsFixtureKind({ kind: 'custom', legacy_kind: 'custom', cycle_kind: 'groups_knockout' }))
      .toBe('groups_knockout');
    expect(settingsFixtureKind({ kind: 'custom', legacy_kind: 'league_double' })).toBe('league_double');
    expect(settingsFixtureKind({ kind: 'league_single' })).toBe('league_single');
    expect(settingsFixtureKind(null)).toBe('');
  });

  it('detects main leagues and the Champions League without a database flag', () => {
    const leagues = [
      { id: '1', name: 'CSFMMPH Ligue 1', kind: 'league' },
      { id: '2', name: 'CSFMMPH Ligue 2', kind: 'league' },
      { id: '3', name: 'CSFMMPH Champions League', kind: 'cup' },
      { id: '4', name: 'CSFMMPH Coupe Nationale', kind: 'cup' },
      { id: '5', name: 'CSFMMPH Championnat National', kind: 'league' },
    ];
    expect(leagues.filter(isMainChampionship).map((row) => row.id)).toEqual(['1', '2', '5']);
    expect(leagues.filter(isChampionsLeague).map((row) => row.id)).toEqual(['3']);
    const detected = findCycleChampionships(leagues);
    expect(detected.main).toHaveLength(3);
    expect(detected.championsLeague?.id).toBe('3');
  });

  it('builds a league plan with the expected double round', () => {
    expect(cyclePlan('league_double').phases[0].double_round).toBe(true);
    expect(cyclePlan('league_single').phases[0].double_round).toBe(false);
    expect(cyclePlan('league_double').cycle_kind).toBe('league_double');
  });

  it('describes the lifecycle stage', () => {
    expect(cycleStage([], false)).toBe('empty');
    expect(cycleStage([{ participants: 10, capacity: 18, matches: 0, closedMatches: 0 }], false)).toBe('registration');
    expect(cycleStage([{ participants: 18, capacity: 18, matches: 0, closedMatches: 0 }], false)).toBe('ready');
    expect(cycleStage([{ participants: 18, capacity: 18, matches: 10, closedMatches: 5 }], false)).toBe('running');
    expect(cycleStage([{ participants: 18, capacity: 18, matches: 10, closedMatches: 10 }], false)).toBe('ready_to_close');
    expect(cycleStage([{ participants: 18, capacity: 18, matches: 10, closedMatches: 10 }], true)).toBe('archived');
  });
});
