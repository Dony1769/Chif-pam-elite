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

const STATUS_TABS = [
  { key: 'open', label: 'À traiter' },
  { key: 'accepted', label: 'Acceptées' },
  { key: 'rejected', label: 'Rejetées' },
  { key: 'all', label: 'Toutes' },
] as const;

const OPEN_STATUSES = ['pending', 'waitlisted'];
const EMPTY_SCOPE = '00000000-0000-0000-0000-000000000000';

type SeasonRef = {
  label?: string;
  championship_id?: string;
  csf_championships?: { name?: string } | null;
};

type ApplicationRow = CsfSeasonApplication & { csf_seasons?: SeasonRef | null };

export default async function ApplicationsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    season?: string;
    championship?: string;
    ok?: string;
    error?: string;
  }>;
}) {
  const params = await searchParams;
  const { season: seasonFilter, championship: championshipFilter, ok, error } = params;
  const statusFilter = STATUS_TABS.some((tab) => tab.key === params.status) ? params.status ?? 'open' : 'open';
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();

  const { data: seasons } = await supabase
    .from('csf_seasons')
    .select('id, label, championship_id')
    .order('created_at', { ascending: false });
  const scopeSeasonIds = championshipFilter
    ? (seasons ?? []).filter((season) => season.championship_id === championshipFilter).map((season) => season.id as string)
    : null;

  let listQuery = supabase
    .from('csf_season_applications')
    .select('*, csf_members!csf_season_applications_member_id_fkey(nickname, community_code), csf_clubs(name), csf_seasons(label, championship_id, csf_championships(name))')
    .order('created_at', { ascending: false })
    .limit(400);
  if (statusFilter === 'open') listQuery = listQuery.in('status', OPEN_STATUSES);
  else if (statusFilter !== 'all') listQuery = listQuery.eq('status', statusFilter);
  if (seasonFilter) listQuery = listQuery.eq('season_id', seasonFilter);
  if (scopeSeasonIds) listQuery = listQuery.in('season_id', scopeSeasonIds.length > 0 ? scopeSeasonIds : [EMPTY_SCOPE]);

  let counterQuery = supabase.from('csf_season_applications').select('status');
  if (seasonFilter) counterQuery = counterQuery.eq('season_id', seasonFilter);
  if (scopeSeasonIds) counterQuery = counterQuery.in('season_id', scopeSeasonIds.length > 0 ? scopeSeasonIds : [EMPTY_SCOPE]);

  const [{ data: applications }, { data: statuses }, { data: championships }] = await Promise.all([
    listQuery,
    counterQuery,
    supabase.from('csf_championships').select('id, name').order('name'),
  ]);

  const counts = { pending: 0, waitlisted: 0, accepted: 0, rejected: 0, total: 0 };
  (statuses ?? []).forEach((row) => {
    const key = row.status as keyof typeof counts;
    if (key in counts) counts[key] += 1;
    counts.total += 1;
  });
  const openCount = counts.pending + counts.waitlisted;

  const priority: Record<string, number> = { pending: 0, waitlisted: 1, accepted: 2, rejected: 3 };
  const rows = ([...(applications ?? [])] as ApplicationRow[]).sort(
    (left, right) => (priority[left.status] ?? 4) - (priority[right.status] ?? 4)
      || right.created_at.localeCompare(left.created_at),
  );

  const groups = new Map<string, { id: string; name: string; rows: ApplicationRow[] }>();
  rows.forEach((row) => {
    const id = row.csf_seasons?.championship_id ?? 'sans-championnat';
    const name = row.csf_seasons?.csf_championships?.name ?? 'Sans championnat';
    const group = groups.get(id) ?? { id, name, rows: [] };
    group.rows.push(row);
    groups.set(id, group);
  });
  const groupList = [...groups.values()].sort((left, right) => {
    const openLeft = left.rows.filter((row) => OPEN_STATUSES.includes(row.status)).length;
    const openRight = right.rows.filter((row) => OPEN_STATUSES.includes(row.status)).length;
    return openRight - openLeft || left.name.localeCompare(right.name);
  });

  const hrefWith = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      status: statusFilter === 'open' ? undefined : statusFilter,
      season: seasonFilter,
      championship: championshipFilter,
      ...overrides,
    };
    Object.entries(merged).forEach(([key, value]) => {
      if (value) next.set(key, value);
    });
    const query = next.toString();
    return `/csfmmph/admin/applications${query ? `?${query}` : ''}`;
  };

  const scopeLabel = [
    championshipFilter ? (championships ?? []).find((item) => item.id === championshipFilter)?.name : null,
    seasonFilter ? 'saison filtrée' : null,
  ].filter(Boolean).join(' · ');

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Candidatures</div>
            <h1 className="csf-h1">Traitement des candidatures</h1>
            <p className="csf-small csf-muted">
              {openCount > 0
                ? `${openCount} dossier${openCount > 1 ? 's' : ''} à traiter. Les candidatures acceptées sortent de la file.`
                : 'Aucun dossier en attente. Les candidatures acceptées sortent de la file.'}
            </p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Administration</Link>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="admin-kpis">
        <div className="csf-app-kpis">
          <div className="csf-app-kpi" data-tone="open">
            <b data-count={openCount}>{openCount}</b>
            <span>À traiter</span>
          </div>
          <div className="csf-app-kpi" data-tone="accepted">
            <b data-count={counts.accepted}>{counts.accepted}</b>
            <span>Acceptées</span>
          </div>
          <div className="csf-app-kpi" data-tone="rejected">
            <b data-count={counts.rejected}>{counts.rejected}</b>
            <span>Rejetées</span>
          </div>
          <div className="csf-app-kpi" data-tone="total">
            <b data-count={counts.total}>{counts.total}</b>
            <span>Total</span>
          </div>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="admin-filters">
        <div className="csf-app-tabs" role="tablist" aria-label="Statut des candidatures">
          {STATUS_TABS.map((tab) => (
            <Link
              key={tab.key}
              href={hrefWith({ status: tab.key === 'open' ? undefined : tab.key })}
              className={`csf-app-tab${statusFilter === tab.key ? ' is-active' : ''}`}
              role="tab"
              aria-selected={statusFilter === tab.key}
            >
              {tab.label}
              {tab.key === 'open' ? <span className="csf-app-tab__count">{openCount}</span> : null}
            </Link>
          ))}
        </div>
        <details className="csf-disclosure" open={Boolean(seasonFilter || championshipFilter)}>
          <summary>Filtres{scopeLabel ? ` · ${scopeLabel}` : ''}</summary>
          <div className="csf-disclosure__body">
            <SearchForm className="csf-form">
              <input type="hidden" name="status" value={statusFilter} />
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="championship">Championnat</label>
                  <select className="csf-select" id="championship" name="championship" defaultValue={championshipFilter ?? ''}>
                    <option value="">Tous</option>
                    {(championships ?? []).map((championship) => (
                      <option key={championship.id} value={championship.id}>{championship.name}</option>
                    ))}
                  </select>
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="season">Saison</label>
                  <select className="csf-select" id="season" name="season" defaultValue={seasonFilter ?? ''}>
                    <option value="">Toutes</option>
                    {(seasons ?? [])
                      .filter((season) => session.isPrincipal || session.championshipIds.includes(season.championship_id as string))
                      .filter((season) => !championshipFilter || season.championship_id === championshipFilter)
                      .map((season) => (
                        <option key={season.id} value={season.id}>{season.label}</option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="csf-row">
                <button className="csf-btn csf-btn--ghost" type="submit">Filtrer</button>
                {seasonFilter || championshipFilter ? (
                  <Link href={hrefWith({ season: undefined, championship: undefined })} className="csf-btn csf-btn--ghost csf-btn--sm">
                    Réinitialiser
                  </Link>
                ) : null}
              </div>
            </SearchForm>
          </div>
        </details>
      </section>

      <section className="csf-section" data-csf-tour="admin-list">
        <SectionHead
          kicker="Dossiers"
          title={`${rows.length} candidature${rows.length > 1 ? 's' : ''}`}
          action={statusFilter === 'open'
            ? <span className="csf-small csf-muted">{groupList.length} championnat{groupList.length > 1 ? 's' : ''}</span>
            : undefined}
        />
        {rows.length === 0 ? (
          <Empty>
            {statusFilter === 'open'
              ? 'Aucune candidature à traiter. Tout est à jour.'
              : 'Aucune candidature ne correspond aux filtres.'}
          </Empty>
        ) : (
          <div className="csf-app-groups">
            {groupList.map((group) => {
              const groupOpen = group.rows.filter((row) => OPEN_STATUSES.includes(row.status)).length;
              const groupAccepted = group.rows.filter((row) => row.status === 'accepted').length;
              return (
                <section key={group.id} className="csf-app-group" data-reveal="fade">
                  <header className="csf-app-group__head">
                    <span className="csf-app-group__name">{group.name}</span>
                    <div className="csf-app-group__counts">
                      {groupOpen > 0 ? <span className="csf-badge csf-badge--gold">{groupOpen} à traiter</span> : null}
                      {groupAccepted > 0 ? (
                        <span className="csf-badge csf-badge--muted">{groupAccepted} acceptée{groupAccepted > 1 ? 's' : ''}</span>
                      ) : null}
                      <span className="csf-badge">{group.rows.length} dossier{group.rows.length > 1 ? 's' : ''}</span>
                    </div>
                  </header>
                  <div className="csf-app-grid">
                    {group.rows.map((application) => {
                      const season = application.csf_seasons;
                      const member = application.csf_members;
                      const club = application.csf_clubs;
                      const canDecide = session.isPrincipal
                        || (season?.championship_id ? session.championshipIds.includes(season.championship_id) : false);
                      const isOpen = application.status === 'pending' || application.status === 'waitlisted';
                      const initials = (member?.nickname ?? 'PL').trim().slice(0, 2).toUpperCase();
                      return (
                        <article key={application.id} className="csf-app-card" data-status={application.status}>
                          <div className="csf-app-card__head">
                            <span className="csf-app-card__avatar" aria-hidden>{initials}</span>
                            <div>
                              <div className="csf-card-title">{member?.nickname ?? application.member_id}</div>
                              <div className="csf-small csf-muted">
                                {member?.community_code ? `${member.community_code} · ` : ''}
                                Saison {season?.label ?? '—'} · {club?.name ?? 'Sans club'}
                              </div>
                            </div>
                            <StatusBadge status={application.status} />
                          </div>
                          {application.message ? (
                            <p className="csf-app-card__message">« {application.message} »</p>
                          ) : null}
                          <div className="csf-app-card__meta">
                            <span>Déposée le {formatDate(application.created_at)}</span>
                            {application.decided_at ? <span>· Décidée le {formatDate(application.decided_at)}</span> : null}
                            {application.waitlist_position ? <span>· Rang liste {application.waitlist_position}</span> : null}
                          </div>
                          {application.decision_reason ? (
                            <p className="csf-small csf-muted">{application.decision_reason}</p>
                          ) : null}
                          {canDecide && isOpen ? (
                            <ActionForm className="csf-app-decide" action={decideApplicationAction}>
                              <input type="hidden" name="applicationId" value={application.id} />
                              <input type="hidden" name="seasonId" value={application.season_id} />
                              <select className="csf-select" name="decision" required aria-label="Décision">
                                <option value="accepted">Accepter</option>
                                <option value="waitlisted">Liste d’attente</option>
                                <option value="rejected">Rejeter</option>
                              </select>
                              <input className="csf-input" name="reason" placeholder="Motif / note" maxLength={240} />
                              <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Décider</button>
                            </ActionForm>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
