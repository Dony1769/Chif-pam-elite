import { NextResponse } from 'next/server';
import { ratingRows } from '@/lib/csfmmph/rating-list';
import { loadNominees } from '@/server/csfmmph/ballon-dor';
import { loadSeasonXi } from '@/server/csfmmph/season-xi';

export const runtime = 'nodejs';

/** Classement des notes avec ses mouvements, pour le rafraîchissement en direct. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const variant = params.get('variant') === 'xi' ? 'xi' : 'ballon';
  const limit = Math.min(Math.max(Number(params.get('limit') ?? 20) || 20, 1), 50);

  const { candidates, moves } = variant === 'xi'
    ? await loadSeasonXi()
    : await loadNominees();

  const response = NextResponse.json({
    rows: ratingRows(candidates, limit, moves.ready ? moves.moves : undefined),
    ready: moves.ready,
    cutoff: moves.cutoff,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
