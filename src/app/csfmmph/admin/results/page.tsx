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

const FILTERS = [
  { key: 'all', label: 'Tout' },
  { key: 'live', label: 'Ouverts' },
  { key: 'submitted', label: 'Soumis' },
  { key: 'disputed', label: 'Contestés' },
] as const;

export default async function AdminResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ filtre?: string }>;
}) {
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) redirect('/csfmmph/dashboard?error=droits');
  const { filtre } = await searchParams;
  const active = FILTERS.some((filter) => filter.key === filtre) ? filtre : 'all';

  const supabase = await csfServerClient();
  const { data } = await supabase
    .from('csf_matches')
    .select('id, status, round_label, scheduled_at, updated_at, csf_seasons(label, championship_id)')
    .in('status', ['live', 'submitted', 'disputed'])
    .order('updated_at', { ascending: false })
    .limit(100);

  const scoped = ((data ?? []) as unknown as PendingMatch[]).filter((match) => {
    if (session.isPrincipal || session.isCouncil) return true;
    return match.csf_seasons?.championship_id ? session.championshipIds.includes(match.csf_seasons.championship_id) : false;
  });
  const disputed = scoped.filter((match) => match.status === 'disputed');
  const submitted = scoped.filter((match) => match.status === 'submitted');
  const live = scoped.filter((match) => match.status === 'live');
  const rows = active === 'all' ? scoped : scoped.filter((match) => match.status === active);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Résultats</div>
            <h1 className="csf-h1">File de validation</h1>
            <p className="csf-small csf-muted">Les matchs ouverts, soumis ou contestés. Ouvrez un match pour terminer le score, valider ou corriger.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
        <div className="csf-stats">
          <div className="csf-stat"><b>{scoped.length}</b><span>À traiter</span></div>
          <div className="csf-stat"><b>{live.length}</b><span>Ouverts</span></div>
          <div className="csf-stat"><b>{submitted.length}</b><span>Soumis</span></div>
          <div className="csf-stat"><b>{disputed.length}</b><span>Contestés</span></div>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="admin-results-list">
        <SectionHead kicker="À traiter" title={`${rows.length} match(s)`} />
        <nav className="csf-admin-toolbar" aria-label="Filtrer les résultats">
          {FILTERS.map((filter) => {
            const count = filter.key === 'all' ? scoped.length
              : filter.key === 'live' ? live.length
                : filter.key === 'submitted' ? submitted.length
                  : disputed.length;
            return (
              <Link
                key={filter.key}
                href={filter.key === 'all' ? '/csfmmph/admin/results' : `/csfmmph/admin/results?filtre=${filter.key}`}
                className={`csf-admin-toolbar__tab${active === filter.key ? ' is-active' : ''}`}
                aria-current={active === filter.key ? 'page' : undefined}
              >
                {filter.label} <b>{count}</b>
              </Link>
            );
          })}
        </nav>
        {rows.length === 0 ? (
          <Empty>{active === 'all' ? 'Aucun résultat en attente.' : 'Aucun match dans ce filtre.'}</Empty>
        ) : (
          <div className="csf-admin-list">
            {rows.map((match) => (
              <Link key={match.id} href={`/csfmmph/matches/${match.id}`} className="csf-admin-list__row">
                <span>
                  <b>{match.csf_seasons?.label ?? 'Saison'} · {match.round_label ?? 'Match'}</b>
                  <small>
                    {match.status === 'disputed' ? 'Contesté' : match.status === 'live' ? 'Ouvert' : 'Soumis'}
                    {match.updated_at ? ` · ${formatDate(match.updated_at)}` : ''}
                    {match.scheduled_at ? ` · joué le ${formatDate(match.scheduled_at)}` : ''}
                  </small>
                </span>
                <span className="csf-admin-list__meta">
                  <StatusBadge status={match.status} />
                  <span className="csf-admin-list__cta">Traiter →</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
