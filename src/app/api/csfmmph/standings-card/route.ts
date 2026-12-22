import {
  standingsCardResponse,
  type StandingsCardLegendEntry,
  type StandingsCardPayload,
} from '@/components/csfmmph/StandingsCard';
import { competitionAccent } from '@/lib/csfmmph/identity';
import {
  standingsCardBracket,
  standingsCardGroups,
  standingsCardRows,
  standingsCardVariant,
  type StandingsCardRound,
  type StandingsCardRow,
  type StandingsCardTieSide,
  type StandingsCardVariant,
} from '@/lib/csfmmph/standings-card';
import { inlineImageUrls } from '@/server/csfmmph/card-logos';
import { loadChampionshipPage } from '@/server/csfmmph/championship';

export const runtime = 'nodejs';

/**
 * Classement d'une saison en PNG, prêt à partager. La carte suit ce que montre
 * la page : les poules d'une phase de groupes, le tableau final dès que la
 * phase éliminatoire est générée, sinon le classement complet. Mêmes données
 * publiques que la page ; la route n'est pas indexable.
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

  const championship = data.championship.name;
  const season = data.season.label ?? '';
  const accent = competitionAccent(data.championship);
  // `view` vient du bouton de partage : la carte montre ce que montre l'onglet.
  // Sans paramètre, la carte suit la phase de la saison (poules puis tableau).
  const requested = url.searchParams.get('view');
  const variant: StandingsCardVariant = requested === 'groups' || requested === 'bracket' || requested === 'table'
    ? requested
    : standingsCardVariant(data);
  // Les poules et le tableau de la Ligue des Champions sont dorés sur le site.
  const cardAccent = variant === 'table' ? accent : 'gold';

  let payload: StandingsCardPayload;

  if (variant === 'groups') {
    const groups = standingsCardGroups(data.phases);
    if (!groups) return new Response('Aucune poule pour cette saison.', { status: 404 });
    const logos = await inlineImageUrls(
      groups.groups.flatMap((group) => group.rows.flatMap((row) => (row.logo ? [row.logo] : []))),
    );
    payload = {
      kind: 'groups',
      championship,
      season,
      accent: cardAccent,
      groups: {
        ...groups,
        groups: groups.groups.map((group) => ({
          ...group,
          rows: group.rows.map((row) => ({ ...row, logo: row.logo ? logos.get(row.logo) ?? null : null })),
        })),
      },
    };
  } else if (variant === 'bracket') {
    const rounds = standingsCardBracket(data.matches);
    if (rounds.length === 0) {
      return new Response('Aucun tableau final pour cette saison.', { status: 404 });
    }
    const logos = await inlineImageUrls(
      rounds.flatMap((round) => round.ties.flatMap((tie) => [tie.home.logo, tie.away.logo]))
        .filter((logo): logo is string => Boolean(logo)),
    );
    const inlined = (side: StandingsCardTieSide): StandingsCardTieSide => ({
      ...side,
      logo: side.logo ? logos.get(side.logo) ?? null : null,
    });
    const inlinedRounds: StandingsCardRound[] = rounds.map((round) => ({
      ...round,
      ties: round.ties.map((tie) => ({ ...tie, home: inlined(tie.home), away: inlined(tie.away) })),
    }));
    payload = { kind: 'bracket', championship, season, accent: cardAccent, rounds: inlinedRounds };
  } else {
    if (data.standings.length === 0) {
      return new Response('Aucun classement pour cette saison.', { status: 404 });
    }
    const base = standingsCardRows(data.standings);
    const logos = await inlineImageUrls(
      base.map((row) => row.logo).filter((logo): logo is string => Boolean(logo)),
    );
    const rows: StandingsCardRow[] = base.map((row) => ({
      ...row,
      logo: row.logo ? logos.get(row.logo) ?? null : null,
    }));
    const legend: StandingsCardLegendEntry[] = data.zoneLegend
      .filter((zone) => zone.type !== 'other')
      .slice(0, 3)
      .map((zone) => ({ label: zone.label, type: zone.type as StandingsCardLegendEntry['type'] }));
    payload = { kind: 'table', championship, season, accent: cardAccent, rows, legend };
  }

  const response = standingsCardResponse(payload);
  response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}
