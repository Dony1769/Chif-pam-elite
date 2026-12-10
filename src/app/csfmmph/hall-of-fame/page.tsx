import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { CsfLogo, Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import { listHallOfFame } from '@/server/csfmmph/data';

export const metadata: Metadata = { title: 'Hall of Fame' };

export default async function HallOfFamePage() {
  const entries = await listHallOfFame();

  return (
    <>
      <PageHero
        eyebrow="Mémoire de la communauté"
        title="CSFMMPH Hall of Fame."
        description="Les players qui ont marqué l’histoire de la communauté. Chaque intronisation est validée par les ADM principaux selon des critères explicites."
        breadcrumbs={[{ label: 'Hall of Fame' }]}
        actions={<Link href="/csfmmph/records" className="csf-btn csf-btn--ghost">Livre des records</Link>}
        variant="archive"
      />

      <section className="csf-section">
        <SectionHead kicker="Légendes" title={`${entries.length} membre(s) intronisé(s)`} />
        {entries.length === 0 ? (
          <Empty title="Le Hall of Fame s’ouvrira avec les premières légendes.">Les intronisations seront prononcées après les premières saisons officielles.</Empty>
        ) : (
          <div className="csf-grid">
            {entries.map((entry) => {
              const member = entry.csf_members as {
                nickname?: string; community_code?: string; avatar_path?: string | null;
              } | null;
              return (
                <Link
                  key={entry.id}
                  href={`/csfmmph/players/${member?.community_code ?? ''}`}
                  className="csf-card csf-card--gold csf-card--link"
                >
                  <div className="csf-crown">{entry.category} · {entry.induction_year}</div>
                  <div className="csf-hero-champion">
                    <CsfLogo
                      path={member?.avatar_path ?? null}
                      name={member?.nickname ?? 'Légende'}
                      bucket={CSF_BUCKETS.avatars}
                      size="lg"
                    />
                    <div>
                      <div className="csf-h3">{member?.nickname ?? 'Légende'}</div>
                      <div className="csf-small csf-muted">{member?.community_code}</div>
                    </div>
                  </div>
                  {entry.justification ? <p className="csf-card-text">{entry.justification}</p> : null}
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">Intronisé le {formatDate(entry.inducted_at)}</span>
                    <span className="csf-gold">Profil ›</span>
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
