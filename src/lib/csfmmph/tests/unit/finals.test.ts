import { EMPTY_FINAL_INDEX, championshipHasFinal, indexFinalPhases, isFinalAward, mergeFinalIndexes } from '../../finals';

describe('finales', () => {
  it('ne retient que les phases éliminatoires', () => {
    const index = indexFinalPhases([
      { season_id: 's1', phase_type: 'league', csf_seasons: { championship_id: 'c1' } },
      { season_id: 's2', phase_type: 'knockout', csf_seasons: { championship_id: 'c2' } },
      { season_id: 's3', phase_type: 'playoff', csf_seasons: null },
    ]);
    expect([...index.seasons].sort()).toEqual(['s2', 's3']);
    expect([...index.championships]).toEqual(['c2']);
  });

  it('lit la relation de championnat même renvoyée en tableau', () => {
    const index = indexFinalPhases([{ season_id: 's1', phase_type: 'knockout', csf_seasons: [{ championship_id: 'c9' }] }]);
    expect(index.championships.has('c9')).toBe(true);
  });

  it('fusionne plusieurs index', () => {
    const merged = mergeFinalIndexes(
      indexFinalPhases([{ season_id: 's1', phase_type: 'knockout', csf_seasons: null }]),
      indexFinalPhases([{ season_id: 's2', phase_type: 'knockout', csf_seasons: { championship_id: 'c2' } }]),
    );
    expect(merged.seasons.size).toBe(2);
    expect(merged.championships.has('c2')).toBe(true);
  });

  it('ne compte un titre de ligue comme finale que si la saison a une phase éliminatoire', () => {
    const index = indexFinalPhases([{ season_id: 'ko', phase_type: 'knockout', csf_seasons: null }]);
    expect(isFinalAward({ season_id: 'league', csf_trophies: { category: 'title' } }, index)).toBe(false);
    expect(isFinalAward({ season_id: 'ko', csf_trophies: { category: 'title' } }, index)).toBe(true);
    expect(isFinalAward({ season_id: 'ko', csf_trophies: { category: 'runner_up' } }, index)).toBe(true);
    expect(isFinalAward({ season_id: 'ko', csf_trophies: { category: 'top_scorer' } }, index)).toBe(false);
    expect(isFinalAward({ season_id: 'ko', csf_trophies: { category: 'title' } }, EMPTY_FINAL_INDEX)).toBe(false);
  });

  it('reconnaît les championnats qui se décident par une finale', () => {
    const index = indexFinalPhases([{ season_id: 's1', phase_type: 'knockout', csf_seasons: { championship_id: 'ldc' } }]);
    expect(championshipHasFinal('cdm', 'special', index)).toBe(true);
    expect(championshipHasFinal('coupe', 'cup', index)).toBe(true);
    expect(championshipHasFinal('ldc', 'league', index)).toBe(true);
    expect(championshipHasFinal('bundesliga', 'league', index)).toBe(false);
  });
});
