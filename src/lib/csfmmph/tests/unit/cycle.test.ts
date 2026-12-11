import { CYCLE_FORMATS, cycleStage, isSeasonFinished, isSeasonFull, validateCycleConfig } from '../../cycle';

describe('cycle helpers', () => {
  it('exposes the five European formats with 18 or 20 players', () => {
    expect(CYCLE_FORMATS).toHaveLength(5);
    expect(CYCLE_FORMATS.map((format) => format.capacity)).toEqual([20, 20, 20, 18, 18]);
  });

  it('accepts a coherent qualification split', () => {
    expect(validateCycleConfig({ capacity: 18, direct: 4, playoff: 2 })).toBeNull();
    expect(validateCycleConfig({ capacity: 20, direct: 0, playoff: 2 })).toBeNull();
  });

  it('rejects invalid capacities and splits', () => {
    expect(validateCycleConfig({ capacity: 1, direct: 1, playoff: 0 })).toContain('capacité');
    expect(validateCycleConfig({ capacity: 18, direct: 4, playoff: 3 })).toContain('barrage');
    expect(validateCycleConfig({ capacity: 18, direct: 16, playoff: 2 })).toContain('moins nombreux');
  });

  it('detects full rosters and finished seasons', () => {
    expect(isSeasonFull({ participants: 18, capacity: 18, matches: 0, closedMatches: 0 })).toBe(true);
    expect(isSeasonFull({ participants: 17, capacity: 18, matches: 0, closedMatches: 0 })).toBe(false);
    expect(isSeasonFinished({ participants: 18, capacity: 18, matches: 306, closedMatches: 306 })).toBe(true);
    expect(isSeasonFinished({ participants: 18, capacity: 18, matches: 306, closedMatches: 305 })).toBe(false);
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
