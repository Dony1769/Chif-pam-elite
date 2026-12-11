import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FormatBuilder } from '@/components/csfmmph/FormatBuilder';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { createFormatPlanAction } from '../../competition-actions';

export const metadata: Metadata = { title: 'Constructeur de formats' };

export default async function FormatsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!session.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const [{ data: formats }, { data: versions }] = await Promise.all([
    supabase.from('csf_championship_formats').select('*').order('created_at', { ascending: false }),
    supabase.from('csf_format_versions').select('*').order('version', { ascending: false }),
  ]);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Formats</div>
            <h1 className="csf-h1">Constructeur de compétitions</h1>
            <p className="csf-small csf-muted">Composez les phases, les groupes, les barrages et les tableaux.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Administration</Link>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="format-builder">
        <SectionHead kicker="Nouveau format" title="Assembler les phases" />
        <FormatBuilder action={createFormatPlanAction} />
      </section>

      <section className="csf-section" data-csf-tour="format-library">
        <SectionHead kicker="Bibliothèque" title={`${formats?.length ?? 0} format(s)`} />
        {!formats || formats.length === 0 ? (
          <Empty>Aucun format officiel.</Empty>
        ) : (
          <div className="csf-grid">
            {formats.map((format) => {
              const formatVersions = (versions ?? []).filter((version) => version.format_id === format.id);
              return (
                <div key={format.id} className="csf-card">
                  <div className="csf-card-head">
                    <h3 className="csf-card-title">{format.name}</h3>
                    <span className="csf-badge">{format.kind}</span>
                  </div>
                  <p className="csf-card-text">{format.description || 'Format officiel CSFMMPH.'}</p>
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">{formatVersions.length} version(s)</span>
                    <span className="csf-small csf-muted">{formatDate(format.created_at)}</span>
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
