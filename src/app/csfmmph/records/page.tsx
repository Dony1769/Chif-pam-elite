import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import type { CsfMember, CsfSeason } from '@/lib/csfmmph/types';
import { csfPublicClient } from '@/server/csfmmph/client';
import { listRecords } from '@/server/csfmmph/data';

export const metadata: Metadata = { title: 'Livre des records' };

export default async function RecordsPage() {
  const records = await listRecords();
  const db = csfPublicClient();
  const memberIds = Array.from(new Set(records.map((r) => r.holder_member_id).filter(Boolean) as string[]));
  const seasonIds = Array.from(new Set(records.map((r) => r.season_id).filter(Boolean) as string[]));
  const matchIds = Array.from(new Set(records.map((r) => r.match_id).filter(Boolean) as string[]));
  const empty = '00000000-0000-0000-0000-000000000000';
  const [{ data: members }, { data: seasons }, { data: matches }] = db
    ? await Promise.all([
        db.from('csf_members').select('*').in('id', memberIds.length ? memberIds : [empty]),
        db.from('csf_seasons').select('id, label').in('id', seasonIds.length ? seasonIds : [empty]),
        db.from('csf_matches').select('id, season_id, round_label, matchday').in('id', matchIds.length ? matchIds : [empty]),
      ])
    : [{ data: [] as CsfMember[] }, { data: [] as Pick<CsfSeason, 'id' | 'label'>[] }, { data: [] }];
  const memberMap = new Map((members ?? []).map((m) => [m.id, m as CsfMember]));
  const seasonMap = new Map((seasons ?? []).map((s) => [s.id, s as Pick<CsfSeason, 'id' | 'label'>]));
  const matchMap = new Map((matches ?? []).map((m) => [m.id, m as { id: string; season_id: string; round_label: string | null; matchday: number | null }]));

  return (
    <>
      <PageHero
        eyebrow="Livre des records"
        title="Les limites de la communauté."
        description="Chaque record est recalculé à partir des résultats historiques validés. Il conserve son détenteur, sa valeur et la saison de référence."
        breadcrumbs={[{ label: 'Livre des records' }]}
        actions={(
          <>
            <Link href="/csfmmph/hall-of-fame" className="csf-btn csf-btn--ghost">Voir le Hall of Fame</Link>
            <ShareLinks url={csfAbsoluteUrl('/csfmmph/records')} title="Livre des records CSFMMPH" text="Découvrez les records de la communauté CSFMMPH." label="Partager" />
          </>
        )}
      />

      <section className="csf-section" data-csf-tour="records-list">
        <SectionHead kicker="Records officiels" title={`${records.length} record(s)`} />
        {records.length === 0 ? (
          <Empty title="Le livre des records attend son premier nom.">Les records seront calculés à la clôture des premières saisons.</Empty>
        ) : (
          <div className="csf-grid">
            {records.map((record) => {
              const member = record.holder_member_id ? memberMap.get(record.holder_member_id) : null;
              const season = record.season_id ? seasonMap.get(record.season_id) : null;
              const match = record.match_id ? matchMap.get(record.match_id) : null;
              const data = record.data as Record<string, unknown>;
              const played = typeof data.played === 'number' ? data.played : null;
              const from = typeof data.from === 'string' ? data.from : null;
              const to = typeof data.to === 'string' ? data.to : null;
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
                  {season || match || played !== null || from || to ? (
                    <div className="csf-record-evidence">
                      <span className="csf-small csf-muted">Preuve vérifiable</span>
                      <div className="csf-row">
                        {season ? <Link href={`/csfmmph/seasons/${season.id}`} className="csf-badge">Saison {season.label}</Link> : null}
                        {match ? <Link href={`/csfmmph/matches/${match.id}`} className="csf-badge">{match.round_label || (match.matchday ? `Journée ${match.matchday}` : 'Match')}</Link> : null}
                        {played !== null ? <span className="csf-badge">{played} matchs pris en compte</span> : null}
                        {from && to ? <span className="csf-badge">{formatDate(from)} → {formatDate(to)}</span> : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="csf-section">
        <SectionHead kicker="Méthode" title="Un record doit pouvoir être vérifié." />
        <div className="csf-grid">
          <div className="csf-card">
            <h3 className="csf-card-title">Résultats validés uniquement</h3>
            <p className="csf-card-text">Les records ignorent les matchs non validés, les forfaits non confirmés et les résultats contestés.</p>
          </div>
          <div className="csf-card">
            <h3 className="csf-card-title">Recalcul à chaque clôture</h3>
            <p className="csf-card-text">La fonction officielle recalcule les records après chaque saison terminée et conserve la date du calcul.</p>
          </div>
          <div className="csf-card">
            <h3 className="csf-card-title">Preuve conservée</h3>
            <p className="csf-card-text">Le détenteur, la saison, le match et les paramètres du calcul restent consultables dans l’archive.</p>
          </div>
        </div>
      </section>
    </>
  );
}
