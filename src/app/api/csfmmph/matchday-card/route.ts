import { matchdayCardResponse } from '@/components/csfmmph/MatchdayCard';
import { competitionAccent } from '@/lib/csfmmph/identity';
import { matchdayCardRows, matchdayCardTitle } from '@/lib/csfmmph/matchday-card';
import { inlineRowLogos } from '@/server/csfmmph/card-logos';
import { loadMatchdayMatches } from '@/server/csfmmph/championship';
import { getChampionshipBySlug, listSeasons } from '@/server/csfmmph/data';

export const runtime = 'nodejs';

/**
 * Carte PNG d'une journée, prête à partager sur WhatsApp ou à enregistrer.
 * Les données sont publiques (les mêmes que la page du championnat), la route
 * reste donc accessible sans session ; elle n'est pas indexable.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get('slug') ?? '';
  const seasonId = url.searchParams.get('season') ?? '';
  const matchday = Number(url.searchParams.get('matchday') ?? '');
  if (!slug || !seasonId || !Number.isInteger(matchday) || matchday < 1) {
    return new Response('Journée introuvable.', { status: 400 });
  }

  const championship = await getChampionshipBySlug(slug);
  if (!championship) return new Response('Championnat introuvable.', { status: 404 });

  const season = (await listSeasons(championship.id)).find((item) => item.id === seasonId);
  if (!season) return new Response('Saison introuvable.', { status: 404 });

  const matches = await loadMatchdayMatches(season.id, matchday);
  if (matches.length === 0) return new Response('Aucun match pour cette journée.', { status: 404 });

  const response = matchdayCardResponse({
    championship: championship.name,
    season: season.label ?? '',
    title: matchdayCardTitle(matchday, matches[0]?.roundLabel ?? null),
    accent: competitionAccent(championship),
    rows: await inlineRowLogos(matchdayCardRows(matches)),
  });
  response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}
