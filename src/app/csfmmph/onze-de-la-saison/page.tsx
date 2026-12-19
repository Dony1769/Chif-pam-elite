import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { Empty, SectionHead } from '@/components/csfmmph/ui';
import { Lineup } from '@/components/csfmmph/championship/Lineup';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { buildXi, lineupCandidates } from '@/lib/csfmmph/lineup';
import { coverageLabel, formatRating, preferredRole } from '@/lib/csfmmph/ratings';
import type { ChampionshipMatch } from '@/lib/csfmmph/championship-view';
import { loadChampionshipPage } from '@/server/csfmmph/championship';
import { listChampionships } from '@/server/csfmmph/data';

export const metadata: Metadata = {
  title: 'Onze de la saison',
  description: 'La crème de la crème : le onze type des cinq championnats principaux de la CSFMMPH, établi sur les notes de la saison.',
};

/** Seuil d'entrée dans le onze des cinq ligues réunies. */
const SEASON_XI_MIN_RATING = 6;

const ROLE_LABEL: Record<string, string> = {
  GK: 'Gardien',
  DEF: 'Défenseur',
  MID: 'Milieu',
  ATT: 'Attaquant',
};

type LeagueBlock = {
  slug: string;
  name: string;
  seasonLabel: string | null;
  matches: ChampionshipMatch[];
};

export default async function SeasonXiPage() {
  const championships = await listChampionships();
  const leagues = championships.filter(
    (championship) => championship.kind === 'league' && championship.category === 'main',
  );

  // En parallèle : cinq championnats chargés en série dépassaient le temps
  // limite de la fonction, ce qui servait une page d'incident.
  const loaded = await Promise.all(
    leagues.map(async (league) => ({ league, data: await loadChampionshipPage(league.slug) })),
  );
  const blocks: LeagueBlock[] = loaded.flatMap(({ league, data }) => (
    data && data.season
      ? [{
        slug: league.slug,
        name: league.name,
        seasonLabel: data.season.label ?? null,
        matches: data.matches,
      }]
      : []
  ));

  const allMatches = blocks.flatMap((block) => block.matches);
  const candidates = lineupCandidates(allMatches);
  const slots = buildXi(candidates, { minRating: SEASON_XI_MIN_RATING });
  const top = candidates.slice(0, 10);
  const filled = slots.filter((slot) => slot.player).length;

  return (
    <>
      <PageHero
        eyebrow="La crème de la crème"
        title="Onze de la saison."
        description="Les cinq championnats principaux réunis : un seul 4-3-3, établi sur les notes de la saison. Chaque note vient du résultat et, quand ils sont relevés, des tirs, de la possession, des passes, des fautes et des hors-jeu."
        breadcrumbs={[{ label: 'Onze de la saison' }]}
        actions={(
          <>
            <Link href="/csfmmph/ballon-dor" className="csf-btn csf-btn--ghost">Ballon d’Or</Link>
            <ShareLinks
              url={csfAbsoluteUrl('/csfmmph/onze-de-la-saison')}
              title="CSFMMPH — Onze de la saison"
              text="La crème de la crème des cinq championnats CSFMMPH."
              label="Partager"
            />
          </>
        )}
        variant="archive"
      />

      {blocks.length === 0 ? (
        <Empty title="Aucune saison à réunir.">Les onzes apparaîtront dès les premiers résultats validés.</Empty>
      ) : (
        <>
          <section className="csf-section" data-csf-tour="season-xi">
            <SectionHead kicker={`4-3-3 · ${filled}/11`} title="Le onze des cinq ligues" />
            <Lineup slots={slots} />
            <p className="csf-ch-note csf-ch-note--muted">
              Seuls les players à 6 de moyenne ou plus y entrent, et chacun n’occupe qu’un poste :
              aucune ligue n’a de quota, une même ligue peut donc en placer trois ou quatre.
            </p>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Notes" title="Les 10 meilleures notes de la saison" />
            <ol className="csf-ch-xi-list">
              {top.map((candidate, index) => (
                <li key={candidate.participationId} className="csf-ch-xi-row">
                  <span className="csf-ch-xi-row__rank">{index + 1}</span>
                  <span className="csf-ch-xi-row__id">
                    <b>{candidate.name}</b>
                    <small>
                      {candidate.clubName ? `${candidate.clubName} · ` : ''}
                      {ROLE_LABEL[preferredRole(candidate.summary)]} · {candidate.summary.matches} match(s)
                    </small>
                  </span>
                  <span className="csf-ch-xi-row__meta">
                    <em>{coverageLabel(candidate.summary)}</em>
                    <span className="csf-ch-xi-row__note">{formatRating(candidate.summary.average)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Par championnat" title="Les ligues réunies" />
            <div className="csf-grid">
              {blocks.map((block) => {
                const leagueCandidates = lineupCandidates(block.matches);
                const best = leagueCandidates[0];
                return (
                  <Link key={block.slug} href={`/csfmmph/championships/${block.slug}`} className="csf-card">
                    <div className="csf-kicker">{block.seasonLabel ?? 'Saison'}</div>
                    <h3 className="csf-card-title">{block.name}</h3>
                    <p className="csf-card-text">
                      {!best
                        ? 'Aucun match validé pour l’instant.'
                        : `${leagueCandidates.length} players notés · meilleure note ${formatRating(best.summary.average)} (${best.name}).`}
                    </p>
                  </Link>
                );
              })}
            </div>
          </section>
        </>
      )}
    </>
  );
}
