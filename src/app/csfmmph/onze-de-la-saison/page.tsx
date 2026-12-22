import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { Empty, SectionHead } from '@/components/csfmmph/ui';
import { Bench } from '@/components/csfmmph/championship/Bench';
import { Lineup } from '@/components/csfmmph/championship/Lineup';
import { SeasonXiShare } from '@/components/csfmmph/SeasonXiShare';
import { TopPlayersShare } from '@/components/csfmmph/TopPlayersShare';
import { LiveTopRatings } from '@/components/csfmmph/LiveTopRatings';
import { ratingRows } from '@/lib/csfmmph/rating-list';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { lineupCandidates } from '@/lib/csfmmph/lineup';
import { formatRating } from '@/lib/csfmmph/ratings';
import { loadSeasonXi } from '@/server/csfmmph/season-xi';

export const metadata: Metadata = {
  title: 'Onze de la saison',
  description: 'La crème de la crème : le onze type des cinq championnats principaux de la CSFMMPH, établi sur les notes de la saison.',
};

export default async function SeasonXiPage() {
  const { blocks, candidates, slots, bench, moves } = await loadSeasonXi();
  const top = candidates.slice(0, 10);
  const filled = slots.filter((slot) => slot.player).length;
  const season = blocks.find((block) => block.seasonLabel)?.seasonLabel ?? null;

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
            <SeasonXiShare season={season} />
            <TopPlayersShare />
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
            <Bench slots={bench} />
            <p className="csf-ch-note csf-ch-note--muted">
              Seuls les players à 6 de moyenne ou plus y entrent. Chaque ligue compose d’abord son
              onze, puis les lignes se comparent entre ligues : gardien contre gardiens, défenseurs
              contre défenseurs, milieux contre milieux, attaquants contre attaquants. Aucune ligue
              n’a de quota, une même ligue peut donc en placer trois ou quatre.
            </p>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Notes" title="Les 10 meilleures notes de la saison" />
            <LiveTopRatings
              initial={ratingRows(top, 10, moves.ready ? moves.moves : undefined)}
              variant="xi"
              limit={10}
            />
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
