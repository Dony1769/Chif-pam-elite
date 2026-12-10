import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import type { CsfMember } from '@/lib/csfmmph/types';
import { csfPublicClient } from '@/server/csfmmph/client';
import { listRecords } from '@/server/csfmmph/data';

export const metadata: Metadata = { title: 'Livre des records' };

export default async function RecordsPage() {
  const records = await listRecords();
  const db = csfPublicClient();
  const memberIds = Array.from(new Set(records.map((r) => r.holder_member_id).filter(Boolean) as string[]));
  const { data: members } = db && memberIds.length
    ? await db.from('csf_members').select('*').in('id', memberIds)
    : { data: [] as CsfMember[] };
  const memberMap = new Map((members ?? []).map((m) => [m.id, m as CsfMember]));

  return (
    <>
      <PageHero
        eyebrow="Livre des records"
        title="Les limites de la communauté."
        description="Chaque record est recalculé à partir des résultats historiques validés. Il conserve son détenteur, sa valeur et la saison de référence."
        breadcrumbs={[{ label: 'Livre des records' }]}
        actions={<Link href="/csfmmph/hall-of-fame" className="csf-btn csf-btn--ghost">Voir le Hall of Fame</Link>}
      />

      <section className="csf-section">
        <SectionHead kicker="Records officiels" title={`${records.length} record(s)`} />
        {records.length === 0 ? (
          <Empty title="Le livre des records attend son premier nom.">Les records seront calculés à la clôture des premières saisons.</Empty>
        ) : (
          <div className="csf-grid">
            {records.map((record) => {
              const member = record.holder_member_id ? memberMap.get(record.holder_member_id) : null;
              return (
                <div key={record.id} className="csf-card csf-card--gold">
                  <div className="csf-card-head">
                    <h3 className="csf-card-title">{record.label}</h3>
                    <span className="csf-badge csf-badge--gold">{Number(record.value)} {record.unit ?? ''}</span>
                  </div>
                  <div className="csf-spread">
                    {member ? (
                      <Link href={`/csfmmph/players/${member.community_code}`} className="csf-gold">
                        {member.nickname}
                      </Link>
                    ) : (
                      <span className="csf-small csf-muted">Détenteur à confirmer</span>
                    )}
                    <span className="csf-small csf-muted">Calculé le {formatDate(record.computed_at)}</span>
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
