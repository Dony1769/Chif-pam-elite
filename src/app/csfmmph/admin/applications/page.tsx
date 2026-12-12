import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import type { CsfSeasonApplication } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { decideApplicationAction } from '../../competition-actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { SearchForm } from '@/components/csfmmph/SearchForm';

export const metadata: Metadata = { title: 'Candidatures' };

export default async function ApplicationsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; season?: string; ok?: string; error?: string }>;
}) {
  const { status: statusFilter, season: seasonFilter, ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();

  let query = supabase
    .from('csf_season_applications')
    .select('*, csf_members!csf_season_applications_member_id_fkey(nickname, community_code), csf_clubs(name), csf_seasons(label, championship_id, csf_championships(name))')
    .order('created_at', { ascending: false })
    .limit(200);
  if (statusFilter) query = query.eq('status', statusFilter);
  if (seasonFilter) query = query.eq('season_id', seasonFilter);
  const [{ data: applications }, { data: seasons }] = await Promise.all([
    query,
    supabase.from('csf_seasons').select('id, label, championship_id').order('created_at', { ascending: false }),
  ]);

  const priority: Record<string, number> = { pending: 0, waitlisted: 1 };
  const rows = ([...(applications ?? [])] as CsfSeasonApplication[]).sort(
    (left, right) => (priority[left.status] ?? 2) - (priority[right.status] ?? 2),
  );
  const filterLabel = [statusFilter, seasonFilter ? 'saison filtrée' : null].filter(Boolean).join(' · ');

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Candidatures</div>
            <h1 className="csf-h1">Traitement des candidatures</h1>
            <p className="csf-small csf-muted">Acceptez, rejetez ou placez en liste d’attente. Chaque décision est notifiée et journalisée.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Administration</Link>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="admin-filters">
        <details className="csf-disclosure" open={Boolean(statusFilter || seasonFilter)}>
          <summary>Filtres{filterLabel ? ` · ${filterLabel}` : ''}</summary>
          <div className="csf-disclosure__body">
            <SearchForm className="csf-form">
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="status">Statut</label>
                  <select className="csf-select" id="status" name="status" defaultValue={statusFilter ?? ''}>
                    <option value="">Tous</option>
                    <option value="pending">En attente</option>
                    <option value="waitlisted">Liste d’attente</option>
                    <option value="accepted">Acceptées</option>
                    <option value="rejected">Rejetées</option>
                  </select>
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="season">Saison</label>
                  <select className="csf-select" id="season" name="season" defaultValue={seasonFilter ?? ''}>
                    <option value="">Toutes</option>
                    {(seasons ?? []).filter((s) => session.isPrincipal || session.championshipIds.includes(s.championship_id as string)).map((season) => (
                      <option key={season.id} value={season.id}>{season.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button className="csf-btn csf-btn--ghost" type="submit">Filtrer</button>
            </SearchForm>
          </div>
        </details>
      </section>

      <section className="csf-section" data-csf-tour="admin-list">
        <SectionHead kicker="Dossiers" title={`${rows.length} candidature(s)`} />
        {rows.length === 0 ? (
          <Empty>Aucune candidature ne correspond aux filtres.</Empty>
        ) : (
          <div className="csf-section">
            {rows.map((application) => {
              const season = application.csf_seasons as { label?: string; championship_id?: string; csf_championships?: { name?: string } | null } | null;
              const member = application.csf_members as { nickname?: string; community_code?: string } | null;
              const club = application.csf_clubs as { name?: string } | null;
              const canDecide = session.isPrincipal || (season?.championship_id ? session.championshipIds.includes(season.championship_id) : false);
              return (
                <div key={application.id} className="csf-card">
                  <div className="csf-spread">
                    <div>
                      <div className="csf-card-title">{member?.nickname ?? application.member_id}</div>
                      <div className="csf-small csf-muted">
                        {member?.community_code ?? ''} · {season?.csf_championships?.name ?? 'Compétition'} · Saison {season?.label ?? '—'} · {club?.name ?? 'Sans club'}
                      </div>
                    </div>
                    <StatusBadge status={application.status} />
                  </div>
                  {application.message ? <p className="csf-card-text">{application.message}</p> : null}
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">Déposée le {formatDate(application.created_at)}</span>
                    {application.decision_reason ? <span className="csf-small csf-muted">{application.decision_reason}</span> : null}
                  </div>
                  {canDecide && (application.status === 'pending' || application.status === 'waitlisted') ? (
                    <ActionForm className="csf-row" action={decideApplicationAction} style={{ marginTop: 10 }}>
                      <input type="hidden" name="applicationId" value={application.id} />
                      <input type="hidden" name="seasonId" value={application.season_id} />
                      <select className="csf-select" name="decision" required style={{ maxWidth: 180 }}>
                        <option value="accepted">Accepter</option>
                        <option value="waitlisted">Liste d’attente</option>
                        <option value="rejected">Rejeter</option>
                      </select>
                      <input className="csf-input" name="reason" placeholder="Motif / note" maxLength={240} />
                      <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Décider</button>
                    </ActionForm>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
