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
  title: 'Onze de la saison (Officiel)',
  description: 'Le onze officiel de la CSFMMPH : tous les matchs officiels de la saison comptés, des cinq ligues à la Ligue des Champions, établis sur les notes.',
};

export default async function SeasonXiPage() {
  const { blocks, candidates, slots, bench, moves } = await loadSeasonXi();
  const top = candidates.slice(0, 10);
  const filled = slots.filter((slot) => slot.player).length;
  const season = blocks.find((block) => block.seasonLabel)?.seasonLabel ?? null;

  return (
    <>
      <PageHero
        eyebrow="Officiel"
        title="Onze de la saison."
        description="Tous les matchs officiels de la saison comptent : les cinq ligues et la Ligue des Champions pèsent plein, les coupes la moitié, les sélections un quart, le Week-end Challenge un dixième. Chaque championnat compose son onze, puis les lignes se comparent entre championnats."
        breadcrumbs={[{ label: 'Onze de la saison' }]}
        actions={(
          <>
            <Link href="/csfmmph/ballon-dor" className="csf-btn csf-btn--ghost">Ballon d’Or</Link>
            <SeasonXiShare season={season} />
            <TopPlayersShare />
            <ShareLinks
              url={csfAbsoluteUrl('/csfmmph/onze-de-la-saison')}
              title="CSFMMPH — Onze de la saison"
              text="L’onze officiel de la saison CSFMMPH."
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
            <SectionHead kicker={`4-3-3 · ${filled}/11`} title="L’onze de la saison (Officiel)" />
            <Lineup slots={slots} />
            <Bench slots={bench} />
            <p className="csf-ch-note csf-ch-note--muted">
              Seuls les players à 6 de moyenne ou plus y entrent. Chaque championnat compose d’abord
              son onze — les cinq ligues, la Ligue des Champions, les coupes et les sélections —,
              puis les lignes se comparent entre championnats : gardien contre gardiens, défenseurs
              contre défenseurs, milieux contre milieux, attaquants contre attaquants. Aucun
              championnat n’a de quota, un même championnat peut donc en placer trois ou quatre.
              Un player n’y figure qu’une fois, même s’il joue la Ligue des Champions en plus de sa
              ligue ; ses matchs des deux compétitions comptent dans sa note. La note est réduite
              vers 6,0 tant que l’échantillon est petit : un player à un match ne devance pas une
              saison complète.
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
            <SectionHead kicker="Par championnat" title="Les championnats réunis" />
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
