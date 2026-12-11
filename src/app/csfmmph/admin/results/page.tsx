import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';

export const metadata: Metadata = { title: 'Résultats · Administration', robots: { index: false, follow: false } };

type PendingMatch = {
  id: string;
  status: string;
  round_label?: string | null;
  scheduled_at?: string | null;
  updated_at?: string | null;
  csf_seasons: { label?: string; championship_id?: string } | null;
};

export default async function AdminResultsPage() {
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const { data } = await supabase
    .from('csf_matches')
    .select('id, status, round_label, scheduled_at, updated_at, csf_seasons(label, championship_id)')
    .in('status', ['submitted', 'disputed'])
    .order('updated_at', { ascending: false })
    .limit(100);
  const rows = ((data ?? []) as unknown as PendingMatch[]).filter((match) => {
    if (session.isPrincipal || session.isCouncil) return true;
    return match.csf_seasons?.championship_id ? session.championshipIds.includes(match.csf_seasons.championship_id) : false;
  });

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Résultats</div>
            <h1 className="csf-h1">File de validation</h1>
            <p className="csf-small csf-muted">Les scores soumis ou contestés. Ouvrez un match pour vérifier, valider ou corriger.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="admin-results-list">
        <SectionHead kicker="À traiter" title={`${rows.length} match(s)`} />
        {rows.length === 0 ? (
          <Empty>Aucun résultat en attente.</Empty>
        ) : (
          <div className="csf-admin-list">
            {rows.map((match) => (
              <Link key={match.id} href={`/csfmmph/matches/${match.id}`} className="csf-admin-list__row">
                <span>
                  <b>{match.csf_seasons?.label ?? 'Saison'} · {match.round_label ?? 'Match'}</b>
                  <small>
                    {match.status === 'disputed' ? 'Contesté' : 'Soumis'}
                    {match.updated_at ? ` · ${formatDate(match.updated_at)}` : ''}
                  </small>
                </span>
                <span className="csf-admin-list__meta"><StatusBadge status={match.status} /></span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
