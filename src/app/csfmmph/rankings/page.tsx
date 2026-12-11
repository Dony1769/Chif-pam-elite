import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { CsfLogo, Empty, SectionHead, StatusBadge } from '@/components/csfmmph/ui';
import { getSeasonStandings, listSeasons } from '@/server/csfmmph/data';

export const metadata: Metadata = { title: 'Classements' };

export default async function RankingsPage() {
  const seasons = (await listSeasons()).filter((season) => season.status !== 'draft').slice(0, 8);
  const standings = await Promise.all(seasons.map((season) => getSeasonStandings(season.id)));

  return (
    <>
      <PageHero
        eyebrow="Compétition"
        title="Classements officiels."
        description="Les classements sont calculés uniquement à partir des résultats validés par les ADM. Aucune statistique n’est inventée."
        breadcrumbs={[{ label: 'Classements' }]}
        actions={<Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost">Voir les championnats</Link>}
      />

      <section className="csf-section" data-csf-tour="rankings-list">
        <SectionHead kicker="Saisons" title="Podiums récents" />
        {seasons.length === 0 ? (
          <Empty title="Aucun classement publié." action={<Link href="/csfmmph/championships" className="csf-text-link">Découvrir les compétitions <span aria-hidden>→</span></Link>}>Les classements apparaîtront dès les premiers résultats validés.</Empty>
        ) : (
          <div className="csf-grid">
            {seasons.map((season, index) => {
              const rows = standings[index] ?? [];
              return (
                <div key={season.id} className="csf-card">
                  <div className="csf-card-head">
                    <Link href={`/csfmmph/seasons/${season.id}`} className="csf-card-title">Saison <span className="csf-figure">{season.label}</span></Link>
                    <StatusBadge status={season.status} />
                  </div>
                  {rows.length === 0 ? (
                    <p className="csf-card-text">Classement en attente de résultats validés.</p>
                  ) : (
                    <div className="csf-section">
                      {rows.slice(0, 3).map((row) => (
                        <div key={row.participation_id} className="csf-spread">
                          <Link href={`/csfmmph/players/${row.community_code}`} className="csf-team">
                            <span className="csf-badge csf-badge--gold">{row.position}</span>
                            <CsfLogo path={row.logo_path} name={row.nickname} size="sm" />
                            <span className="csf-team-name">{row.display_name || row.nickname}</span>
                          </Link>
                          <span className="csf-gold">{row.points} pts</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">{season.participant_count} participants</span>
                    <Link href={`/csfmmph/seasons/${season.id}`} className="csf-small csf-gold">Classement complet ›</Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
