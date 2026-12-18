import { standingsCardResponse, type StandingsCardLegendEntry } from '@/components/csfmmph/StandingsCard';
import { competitionAccent } from '@/lib/csfmmph/identity';
import { standingsCardRows, type StandingsCardRow } from '@/lib/csfmmph/standings-card';
import { inlineImageUrls } from '@/server/csfmmph/card-logos';
import { loadChampionshipPage } from '@/server/csfmmph/championship';

export const runtime = 'nodejs';

/**
 * Classement complet d'une saison en PNG, prêt à partager. Mêmes données
 * publiques que la page du championnat ; la route n'est pas indexable.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get('slug') ?? '';
  const seasonId = url.searchParams.get('season') ?? '';
  if (!slug || !seasonId) return new Response('Championnat ou saison manquant.', { status: 400 });

  const data = await loadChampionshipPage(slug, seasonId);
  if (!data?.season || data.season.id !== seasonId) {
    return new Response('Saison introuvable.', { status: 404 });
  }
  if (data.standings.length === 0) {
    return new Response('Aucun classement pour cette saison.', { status: 404 });
  }

  const base = standingsCardRows(data.standings);
  const logos = await inlineImageUrls(base.map((row) => row.logo).filter((logo): logo is string => Boolean(logo)));
  const rows: StandingsCardRow[] = base.map((row) => ({
    ...row,
    logo: row.logo ? logos.get(row.logo) ?? null : null,
  }));

  const legend: StandingsCardLegendEntry[] = data.zoneLegend
    .filter((zone) => zone.type !== 'other')
    .slice(0, 3)
    .map((zone) => ({ label: zone.label, type: zone.type as StandingsCardLegendEntry['type'] }));

  const response = standingsCardResponse({
    championship: data.championship.name,
    season: data.season.label ?? '',
    accent: competitionAccent(data.championship),
    rows,
    legend,
  });
  response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}
