import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, StatusBadge } from '@/components/csfmmph/ui';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { listChampionships, listSeasons } from '@/server/csfmmph/data';

export const metadata: Metadata = { title: 'Championnats' };

export default async function ChampionshipsPage() {
  const [championships, seasons] = await Promise.all([listChampionships(), listSeasons()]);
  const seasonCount = new Map<string, number>();
  for (const season of seasons) {
    seasonCount.set(season.championship_id, (seasonCount.get(season.championship_id) ?? 0) + 1);
  }

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-kicker">Institution sportive</div>
        <h1 className="csf-h1">Championnats permanents.</h1>
        <p className="csf-lead">
          Chaque championnat traverse les saisons. Les éditions terminées sont archivées et restent
          consultables pour toujours.
        </p>
      </section>

      <section className="csf-section">
        <SectionHead kicker="Compétitions officielles" title={`${championships.length} championnat(s)`} />
        {championships.length === 0 ? (
          <Empty>Les championnats officiels seront créés par les ADM principaux.</Empty>
        ) : (
          <div className="csf-grid">
            {championships.map((championship) => {
              const logo = csfPublicUrl(CSF_BUCKETS.championshipLogos, championship.logo_path);
              return (
                <Link key={championship.id} href={`/csfmmph/championships/${championship.slug}`} className="csf-card csf-card--link">
                  <div className="csf-card-head">
                    <div className="csf-team">
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="csf-logo csf-logo--lg" src={logo} alt="" />
                      ) : (
                        <span className="csf-logo csf-logo--lg csf-logo--ph">CSF</span>
                      )}
                      <div>
                        <h3 className="csf-card-title">{championship.name}</h3>
                        <span className="csf-small csf-muted">{seasonCount.get(championship.id) ?? 0} saison(s)</span>
                      </div>
                    </div>
                    <StatusBadge status={championship.status} />
                  </div>
                  <p className="csf-card-text">
                    {championship.description || 'Championnat officiel de la CSFMMPH.'}
                  </p>
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">Classements, calendriers, archives</span>
                    <span className="csf-gold">Entrer ›</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
