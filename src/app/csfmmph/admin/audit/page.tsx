import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';

export const metadata: Metadata = { title: 'Journal d’audit · Administration', robots: { index: false, follow: false } };

export default async function AdminAuditPage() {
  await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const [{ data: logs }, { data: members }] = await Promise.all([
    supabase.from('csf_audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('csf_members').select('id, nickname, community_code'),
  ]);
  const names = new Map((members ?? []).map((member) => [member.id as string, member.nickname as string]));

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Sécurité</div>
            <h1 className="csf-h1">Journal d’audit</h1>
            <p className="csf-small csf-muted">Les opérations sensibles sont conservées avec leur auteur, leur objet et leur justification.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="audit-table">
        <SectionHead kicker="Traçabilité" title={`${logs?.length ?? 0} événement(s)`} />
        {!logs || logs.length === 0 ? (
          <Empty>Aucun événement enregistré.</Empty>
        ) : (
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Auteur</th>
                  <th scope="col">Action</th>
                  <th scope="col">Objet</th>
                  <th scope="col">Justification</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="Date">{formatDate(entry.created_at)}</td>
                    <td data-label="Auteur">{names.get(entry.actor_id as string) ?? entry.actor_role ?? 'Système'}</td>
                    <td data-label="Action">{entry.action}</td>
                    <td data-label="Objet">{entry.entity_type}{entry.entity_id ? ` · ${String(entry.entity_id).slice(0, 8)}` : ''}</td>
                    <td data-label="Justification">
                      {entry.reason ?? '—'}
                      {entry.before_value || entry.after_value ? (
                        <details className="csf-audit-detail">
                          <summary className="csf-small csf-gold">Détail</summary>
                          <pre>{JSON.stringify({ avant: entry.before_value, après: entry.after_value }, null, 2)}</pre>
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
