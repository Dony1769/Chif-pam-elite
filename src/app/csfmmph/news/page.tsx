import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { listAnnouncements } from '@/server/csfmmph/data';

export const metadata: Metadata = { title: 'Actualités' };

export default async function NewsPage() {
  const news = await listAnnouncements(50);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-kicker">Communiqués</div>
        <h1 className="csf-h1">Actualités de la CSFMMPH.</h1>
        <p className="csf-lead">
          Ouvertures d’inscriptions, calendriers, résultats majeurs, champions et décisions de la direction.
        </p>
      </section>

      <section className="csf-section">
        <SectionHead kicker="Publications officielles" title={`${news.length} publication(s)`} />
        {news.length === 0 ? (
          <Empty>Aucune publication pour le moment.</Empty>
        ) : (
          <div className="csf-grid">
            {news.map((item) => (
              <Link key={item.id} href={`/csfmmph/news/${item.slug}`} className="csf-card csf-card--link">
                <div className="csf-card-head">
                  <h3 className="csf-card-title">{item.title}</h3>
                  <StatusBadge status={item.category} />
                </div>
                <p className="csf-card-text">{item.excerpt || 'Communiqué officiel de la CSFMMPH.'}</p>
                <div className="csf-card-foot">
                  <span className="csf-small csf-muted">{formatDate(item.published_at)}</span>
                  <span className="csf-gold">Lire ›</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
