import { csfAbsoluteUrl, csfShareMessage } from '../../share';

describe('CSFMMPH share links', () => {
  it('builds absolute URLs from public paths', () => {
    expect(csfAbsoluteUrl('/csfmmph/championships/ligue-1')).toBe(
      'https://www.chifpam.com/csfmmph/championships/ligue-1',
    );
  });

  it('normalizes paths without a leading slash', () => {
    expect(csfAbsoluteUrl('csfmmph/players/HUIKLOM')).toBe(
      'https://www.chifpam.com/csfmmph/players/HUIKLOM',
    );
  });

  it('formats a share message with the title and URL', () => {
    expect(csfShareMessage('CSFMMPH Ligue 1', 'https://example.test/csfmmph')).toContain(
      'CSFMMPH Ligue 1',
    );
    expect(csfShareMessage('CSFMMPH Ligue 1', 'https://example.test/csfmmph')).toContain(
      'https://example.test/csfmmph',
    );
  });
});
