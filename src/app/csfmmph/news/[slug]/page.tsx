import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { getAnnouncement } from '@/server/csfmmph/data';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const announcement = await getAnnouncement(slug);
  return { title: announcement?.title ?? 'Actualité' };
}

export default async function AnnouncementPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const announcement = await getAnnouncement(slug);
  if (!announcement) notFound();

  const paragraphs = String(announcement.body ?? '').split(/\n{2,}/).filter(Boolean);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-row">
          <StatusBadge status={announcement.category} />
          <span className="csf-small csf-muted">{formatDate(announcement.published_at)}</span>
        </div>
        <h1 className="csf-h1">{announcement.title}</h1>
        {announcement.excerpt ? <p className="csf-lead">{announcement.excerpt}</p> : null}
        <div className="csf-actions">
          <Link href="/csfmmph/news" className="csf-btn csf-btn--ghost">Toutes les actualités</Link>
        </div>
      </section>

      <article className="csf-card" style={{ gap: 16 }}>
        {paragraphs.length === 0 ? (
          <p className="csf-card-text">Publication sans contenu.</p>
        ) : (
          paragraphs.map((paragraph, index) => (
            <p key={index} className="csf-lead" style={{ maxWidth: '100%' }}>{paragraph}</p>
          ))
        )}
      </article>
    </>
  );
}
