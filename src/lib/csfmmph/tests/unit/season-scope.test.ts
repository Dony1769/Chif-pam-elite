import { seasonCountsForXi } from '../../season-scope';

describe('périmètre de l’onze de la saison', () => {
  it('compte les saisons lancées', () => {
    expect(seasonCountsForXi({ status: 'running' }, 's2', 's2')).toBe(true);
    expect(seasonCountsForXi({ status: 'completed' }, 's2', 's2')).toBe(true);
    expect(seasonCountsForXi({ status: 'scheduled' }, 's2', 's2')).toBe(true);
  });

  it('garde une édition archivée tant qu’elle est la plus récente', () => {
    expect(seasonCountsForXi({ status: 'archived' }, 's1', 's1')).toBe(true);
  });

  it('écarte une édition archivée remplacée par une saison plus récente', () => {
    expect(seasonCountsForXi({ status: 'archived' }, 's2', 's1')).toBe(false);
  });

  it('écarte les saisons non lancées', () => {
    expect(seasonCountsForXi({ status: 'registration' }, 's1', 's1')).toBe(false);
    expect(seasonCountsForXi({ status: 'draft' }, 's1', 's1')).toBe(false);
    expect(seasonCountsForXi(null, 's1', 's1')).toBe(false);
  });
});
