import { revalidatePath } from 'next/cache';
import { revalidateRankings } from '@/server/csfmmph/revalidate';

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));

describe('régénération des vues de classement', () => {
  it('rafraîchit les deux pages et les cartes partageables', () => {
    revalidateRankings();
    const paths = (revalidatePath as jest.Mock).mock.calls.map((call) => call[0]);
    expect(paths).toEqual(expect.arrayContaining([
      '/csfmmph/ballon-dor',
      '/csfmmph/onze-de-la-saison',
      '/api/csfmmph/top-players-card',
      '/api/csfmmph/rating-moves',
    ]));
  });
});
