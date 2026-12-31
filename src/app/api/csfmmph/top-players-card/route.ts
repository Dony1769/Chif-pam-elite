import { topPlayersCardResponse } from '@/components/csfmmph/TopPlayersCard';
import { TOP_PLAYERS_LIMIT, topPlayersCardRows } from '@/lib/csfmmph/season-cards';
import { loadNominees } from '@/server/csfmmph/ballon-dor';

export const runtime = 'nodejs';

/** Les vingt meilleures notes de la saison en PNG, prêt à partager. */
export async function GET() {
  const { allCandidates, moves, scopeLabel } = await loadNominees();
  const rows = topPlayersCardRows(allCandidates, TOP_PLAYERS_LIMIT, moves.ready ? moves.moves : undefined);
  if (rows.length === 0) {
    return new Response('Aucune note disponible pour l’instant.', { status: 404 });
  }

  const response = topPlayersCardResponse({
    season: 'Saison en cours',
    scope: scopeLabel,
    rows,
  });
  // Les flèches de la carte suivent les résultats : cache court.
  response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=300');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}
