import { seasonXiCardResponse } from '@/components/csfmmph/SeasonXiCard';
import { xiCardRows } from '@/lib/csfmmph/season-cards';
import { loadSeasonXi } from '@/server/csfmmph/season-xi';

export const runtime = 'nodejs';

/** Onze de la saison (cinq ligues réunies) en PNG, prêt à partager. */
export async function GET() {
  const { blocks, slots } = await loadSeasonXi();
  const rows = xiCardRows(slots);
  if (rows.every((row) => !row.name)) {
    return new Response('Aucun onze à afficher pour l’instant.', { status: 404 });
  }

  const season = blocks.find((block) => block.seasonLabel)?.seasonLabel ?? 'Saison en cours';
  // Le préfixe CSFMMPH est déjà porté par l'écusson : on ne garde que le nom du championnat.
  const leagues = blocks.map((block) => block.name.replace(/^CSFMMPH\s+/i, ''));
  const response = seasonXiCardResponse({ season, leagues, rows });
  response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=120, stale-while-revalidate=600');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}
