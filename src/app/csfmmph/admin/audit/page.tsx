import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionHead } from '@/components/csfmmph/ui';
import { AuditLogTable } from '@/components/csfmmph/admin/AuditLogTable';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import type { AuditEntry } from '@/lib/csfmmph/audit-log';

export const metadata: Metadata = { title: 'Journal d’audit · Administration', robots: { index: false, follow: false } };

export default async function AdminAuditPage() {
  await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const [{ data: logs }, { data: members }] = await Promise.all([
    supabase.from('csf_audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('csf_members').select('id, nickname'),
  ]);
  const actorNames = Object.fromEntries(
    (members ?? []).map((member) => [member.id as string, member.nickname as string]),
  );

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

      <section className="csf-section">
        <SectionHead kicker="Traçabilité" title={`${logs?.length ?? 0} événement(s)`} />
        <AuditLogTable entries={(logs ?? []) as AuditEntry[]} actorNames={actorNames} />
      </section>
    </>
  );
}
