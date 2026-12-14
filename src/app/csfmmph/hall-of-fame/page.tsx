import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { CsfLogo, Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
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
        actions={(
          <>
            <Link href="/csfmmph/records" className="csf-btn csf-btn--ghost">Livre des records</Link>
            <ShareLinks url={csfAbsoluteUrl('/csfmmph/hall-of-fame')} title="CSFMMPH Hall of Fame" text="Découvrez les légendes de la communauté CSFMMPH." label="Partager" />
          </>
        )}
        variant="archive"
      />

      <section className="csf-section" data-csf-tour="hall-criteria">
        <SectionHead kicker="Critères publics" title="Comment une légende est reconnue." />
        <div className="csf-criteria-grid">
          <div className="csf-criteria">
            <span className="csf-criteria__num">01</span>
            <h3 className="csf-card-title">Palmarès vérifiable</h3>
            <p className="csf-card-text">Titres, finales, podiums et records officiels issus de saisons clôturées et archivées.</p>
          </div>
          <div className="csf-criteria">
            <span className="csf-criteria__num">02</span>
            <h3 className="csf-card-title">Longévité et régularité</h3>
            <p className="csf-card-text">Présence dans plusieurs saisons, constance des performances et capacité à durer.</p>
          </div>
          <div className="csf-criteria">
            <span className="csf-criteria__num">03</span>
            <h3 className="csf-card-title">Impact communautaire</h3>
            <p className="csf-card-text">Contribution au développement de la communauté, au fair-play et à l’esprit CSFMMPH.</p>
          </div>
          <div className="csf-criteria">
            <span className="csf-criteria__num">04</span>
            <h3 className="csf-card-title">Validation collégiale</h3>
            <p className="csf-card-text">Décision des ADM principaux, justification publique et aucune intronisation automatique.</p>
          </div>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="hall-inductees">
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
                  className="csf-hof"
                  data-sfx="trophy"
                >
                  <span className="csf-hof__year" aria-hidden>{entry.induction_year}</span>
                  <span className="csf-hof__tag">{entry.category}</span>
                  <div className="csf-hero-champion">
                    <CsfLogo
                      path={member?.avatar_path ?? null}
                      name={member?.nickname ?? 'Légende'}
                      bucket={CSF_BUCKETS.avatars}
                      size="lg"
                    />
                    <div>
                      <h3 className="csf-hof__name">{member?.nickname ?? 'Légende'}</h3>
                      <div className="csf-small csf-muted">{member?.community_code}</div>
                    </div>
                  </div>
                  {entry.justification ? <p className="csf-hof__text">{entry.justification}</p> : null}
                  <div className="csf-hof__foot">
                    <span>Intronisé le {formatDate(entry.inducted_at)}</span>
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
