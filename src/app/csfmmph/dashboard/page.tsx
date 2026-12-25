import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfLogo, Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { TrophyCard } from '@/components/csfmmph/premium/cards';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import type { CsfQualification, CsfSeason, CsfSeasonApplication } from '@/lib/csfmmph/types';
import { isBootstrapEmail } from '@/server/csfmmph/bootstrap';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { markNotificationReadAction } from '../actions';
import { withdrawApplicationAction } from '../competition-actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Mon espace', robots: { index: false, follow: false, nocache: true } };

export default async function DashboardPage() {
  const session = await requireCsfMember();
  const supabase = await csfServerClient();

  const [{ data: participations }, { data: notifications }, { data: awards }, { data: editionAwards }, { data: applications }, { data: qualifications }] = await Promise.all([
    supabase.from('csf_participations').select('*').eq('member_id', session.userId).order('joined_at', { ascending: false }),
    supabase.from('csf_notifications').select('*').eq('member_id', session.userId).order('created_at', { ascending: false }).limit(12),
    supabase.from('csf_trophy_awards').select('*, csf_trophies(name, category), csf_seasons(label)').eq('member_id', session.userId).order('awarded_at', { ascending: false }),
    supabase.from('csf_edition_awards').select('id, edition_no, created_at, csf_trophies(name, category)').eq('member_id', session.userId).order('created_at', { ascending: false }),
    supabase.from('csf_season_applications').select('*, csf_seasons(label, status, csf_championships(name))').eq('member_id', session.userId).order('created_at', { ascending: false }).limit(12),
    supabase.from('csf_qualifications').select('*').eq('member_id', session.userId).order('created_at', { ascending: false }).limit(12),
  ]);

  const seasonIds = (participations ?? []).map((p) => p.season_id);
  const { data: seasons } = seasonIds.length
    ? await supabase.from('csf_seasons').select('*').in('id', seasonIds)
    : { data: [] as CsfSeason[] };
  const seasonMap = new Map(((seasons ?? []) as CsfSeason[]).map((s) => [s.id, s]));

  const participationIds = (participations ?? []).map((p) => p.id);
  const { data: stats } = participationIds.length
    ? await supabase.from('csf_participation_stats').select('*').in('participation_id', participationIds)
    : { data: [] };

  const totals = (stats ?? []).reduce(
    (acc, row) => ({
      played: acc.played + Number(row.played ?? 0),
      wins: acc.wins + Number(row.wins ?? 0),
      goals: acc.goals + Number(row.goals_for ?? 0),
    }),
    { played: 0, wins: 0, goals: 0 },
  );
  const editionAwardRows = ((editionAwards ?? []) as Array<{
    id: string;
    edition_no: string;
    created_at: string;
    csf_trophies: { name?: string; category?: string } | null;
  }>).map((row) => ({
    id: row.id,
    awarded_at: row.created_at,
    csf_trophies: row.csf_trophies,
    csf_seasons: { label: row.edition_no },
    edition: true,
  }));
  const allAwards = [...(awards ?? []), ...editionAwardRows].sort(
    (left, right) => String(right.awarded_at).localeCompare(String(left.awarded_at)),
  );
  const titles = allAwards.filter((a) => (a.csf_trophies as { category?: string } | null)?.category === 'title').length;
  const unread = (notifications ?? []).filter((n) => !n.read_at).length;

  return (
    <>
      <section className="csf-cinema csf-player-hero" data-csf-tour="dashboard-identity">
        <div className="csf-cinema__inner">
          <div className="csf-cinema__grid">
            <div className="csf-hero-champion">
              <CsfLogo path={session.member.avatar_path} name={session.member.nickname} bucket={CSF_BUCKETS.avatars} size="xl" />
              <div>
                <div className="csf-kicker">Espace player</div>
                <h1 className="csf-h1" style={{ margin: '6px 0 8px' }}>{session.member.nickname}</h1>
                <p className="csf-small csf-muted">
                  {session.member.community_code} · Membre depuis {formatDate(session.member.joined_at)}
                  {session.member.status !== 'active' ? ` · ${session.member.status}` : ''}
                </p>
                <div className="csf-actions" style={{ marginTop: 16 }} data-csf-tour="dashboard-actions">
                  <Link href={`/csfmmph/players/${session.member.community_code}`} className="csf-btn csf-btn--ghost">Profil public</Link>
                  <Link href="/csfmmph/profile" className="csf-btn csf-btn--ghost">Modifier mon profil</Link>
                  {!session.isPrincipal && isBootstrapEmail(session.email) ? (
                    <Link href="/csfmmph/admin/bootstrap" className="csf-btn csf-btn--ghost">Activer la direction</Link>
                  ) : null}
                  {(session.isStaff || session.championshipIds.length > 0) ? (
                    <Link href="/csfmmph/admin" className="csf-btn csf-btn--gold">Administration</Link>
                  ) : null}
                </div>
              </div>
            </div>

            <aside className="csf-pcard">
              <div className="csf-pcard__top">
                <span className="csf-ring" style={{ ['--ring' as string]: String(totals.played > 0 ? Math.round((totals.wins / totals.played) * 100) : 0) }}>
                  <span className="csf-ring__value">{totals.played > 0 ? Math.round((totals.wins / totals.played) * 100) : 0}</span>
                </span>
                <div className="csf-pcard__id">
                  <div className="csf-kicker">Taux de victoire</div>
                  <h2 className="csf-pcard__name">{totals.wins} / {totals.played}</h2>
                  <span className="csf-pcard__code">{titles} titre{titles > 1 ? 's' : ''}</span>
                </div>
              </div>
              <div className="csf-pcard__stats">
                <span className="csf-pcard__stat"><b>{totals.goals}</b><span>Buts</span></span>
                <span className="csf-pcard__stat"><b>{participations?.length ?? 0}</b><span>Ligues</span></span>
                <span className="csf-pcard__stat"><b>{titles}</b><span>Titres</span></span>
                <span className="csf-pcard__stat"><b>{unread}</b><span>Notifs</span></span>
              </div>
            </aside>
          </div>
        </div>
        <div className="csf-cinema__kpis">
          <div className="csf-kpi"><b className="csf-kpi__value">{participations?.length ?? 0}</b><span className="csf-kpi__label">Participations</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{totals.played}</b><span className="csf-kpi__label">Matchs joués</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{totals.wins}</b><span className="csf-kpi__label">Victoires</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{titles}</b><span className="csf-kpi__label">Titres</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{unread}</b><span className="csf-kpi__label">Notifications</span></div>
        </div>
      </section>

      <div className="csf-grid csf-grid--2">
        <section className="csf-section" data-csf-tour="dashboard-notifications">
          <SectionHead kicker="Notifications" title="Activité récente" />
          {!notifications || notifications.length === 0 ? (
            <Empty>Aucune notification pour le moment.</Empty>
          ) : (
            <div className="csf-section">
              {notifications.map((notification) => (
                <div key={notification.id} className="csf-card">
                  <div className="csf-card-head">
                    <h3 className="csf-card-title">{notification.title}</h3>
                    {!notification.read_at ? <StatusBadge status="live" label="Nouveau" /> : null}
                  </div>
                  {notification.body ? <p className="csf-card-text">{notification.body}</p> : null}
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">{formatDate(notification.created_at)}</span>
                    <div className="csf-row">
                      {notification.link ? <Link href={notification.link} className="csf-small csf-gold">Ouvrir</Link> : null}
                      {!notification.read_at ? (
                        <ActionForm action={markNotificationReadAction}>
                          <input type="hidden" name="notificationId" value={notification.id} />
                          <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Marquer lu</button>
                        </ActionForm>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="csf-section">
          <SectionHead kicker="Palmarès" title="Mes trophées" />
          {allAwards.length === 0 ? (
            <Empty>Vos trophées apparaîtront ici après la clôture des saisons.</Empty>
          ) : (
            <div className="csf-grid">
              {allAwards.map((award) => {
                const trophy = award.csf_trophies as { name?: string; category?: string } | null;
                const season = award.csf_seasons as { label?: string } | null;
                const isEdition = Boolean((award as { edition?: boolean }).edition);
                return (
                  <TrophyCard
                    key={award.id}
                    label={isEdition ? 'Distinction CSFMMPH' : trophy?.category ?? 'Distinction'}
                    title={trophy?.name ?? 'Trophée'}
                    meta={`${isEdition ? 'Édition' : 'Saison'} ${season?.label ?? '—'} · ${formatDate(award.awarded_at)}`}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="csf-grid csf-grid--2">
        <section className="csf-section">
          <SectionHead kicker="Candidatures" title="Mes demandes d’inscription" />
          {!applications || applications.length === 0 ? (
            <Empty>
              Aucune candidature. <Link className="csf-gold" href="/csfmmph/competitions">Voir les compétitions ouvertes</Link>
            </Empty>
          ) : (
            <div className="csf-section">
              {(applications as CsfSeasonApplication[]).map((application) => {
                const season = application.csf_seasons as { label?: string; status?: string; csf_championships?: { name?: string } | null } | null;
                return (
                  <div key={application.id} className="csf-card">
                    <div className="csf-spread">
                      <span className="csf-card-title">
                        {season?.csf_championships?.name ?? 'Compétition'} · {season?.label ?? 'Saison'}
                      </span>
                      <StatusBadge status={application.status} />
                    </div>
                    <div className="csf-card-foot">
                      <span className="csf-small csf-muted">{formatDate(application.created_at)}</span>
                      {application.status === 'pending' || application.status === 'waitlisted' ? (
                        <ActionForm action={withdrawApplicationAction}>
                          <input type="hidden" name="applicationId" value={application.id} />
                          <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Retirer</button>
                        </ActionForm>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="csf-section">
          <SectionHead kicker="Passerelles" title="Mes qualifications" />
          {!qualifications || qualifications.length === 0 ? (
            <Empty>Les qualifications acquises apparaîtront ici.</Empty>
          ) : (
            <div className="csf-section">
              {(qualifications as CsfQualification[]).map((qualification) => (
                <div key={qualification.id} className="csf-card">
                  <div className="csf-spread">
                    <span className="csf-card-title">Position {qualification.final_position}</span>
                    <StatusBadge status={qualification.status} />
                  </div>
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">{qualification.qualification_type}</span>
                    <span className="csf-small csf-gold">{qualification.target_season_id ? 'Place attribuée' : 'En attente'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="csf-section" data-csf-tour="dashboard-participations">
        <SectionHead kicker="Carrière" title="Mes participations" />
        {!participations || participations.length === 0 ? (
          <Empty>
            Vous n’êtes inscrit à aucune saison. Les ADM de championnat sélectionnent les players
            depuis la liste centrale de la communauté.
          </Empty>
        ) : (
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr>
                  <th scope="col">Saison</th>
                  <th scope="col">Statut</th>
                  <th scope="col" className="num">Matchs</th>
                  <th scope="col" className="num">Victoires</th>
                  <th scope="col" className="num">Buts</th>
                  <th scope="col">Classement</th>
                </tr>
              </thead>
              <tbody>
                {participations.map((participation) => {
                  const season = seasonMap.get(participation.season_id);
                  const stat = (stats ?? []).find((row) => row.participation_id === participation.id);
                  return (
                    <tr key={participation.id}>
                      <td className="csf-cell-team">
                        <Link className="csf-team" href={`/csfmmph/seasons/${participation.season_id}`}>
                          <span className="csf-team-name">{season?.label ?? 'Saison'}</span>
                        </Link>
                      </td>
                      <td data-label="Statut"><StatusBadge status={season?.status ?? 'active'} /></td>
                      <td className="num" data-label="Matchs">{stat?.played ?? 0}</td>
                      <td className="num" data-label="Victoires">{stat?.wins ?? 0}</td>
                      <td className="num" data-label="Buts">{stat?.goals_for ?? 0}</td>
                      <td data-label="Classement">
                        <Link href={`/csfmmph/seasons/${participation.season_id}`} className="csf-gold csf-small">Voir</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
