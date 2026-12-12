import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfLogo, Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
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

  const [{ data: participations }, { data: notifications }, { data: awards }, { data: applications }, { data: qualifications }] = await Promise.all([
    supabase.from('csf_participations').select('*').eq('member_id', session.userId).order('joined_at', { ascending: false }),
    supabase.from('csf_notifications').select('*').eq('member_id', session.userId).order('created_at', { ascending: false }).limit(12),
    supabase.from('csf_trophy_awards').select('*, csf_trophies(name, category), csf_seasons(label)').eq('member_id', session.userId).order('awarded_at', { ascending: false }),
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
  const titles = (awards ?? []).filter((a) => (a.csf_trophies as { category?: string } | null)?.category === 'title').length;
  const unread = (notifications ?? []).filter((n) => !n.read_at).length;

  return (
    <>
      <section className="csf-hero csf-hero--compact" data-csf-tour="dashboard-identity">
        <div className="csf-spread">
          <div className="csf-hero-champion">
            <CsfLogo path={session.member.avatar_path} name={session.member.nickname} bucket={CSF_BUCKETS.avatars} size="xl" />
            <div>
              <div className="csf-kicker">Espace player</div>
              <h1 className="csf-h1">{session.member.nickname}</h1>
              <p className="csf-small csf-muted">
                {session.member.community_code} · Membre depuis {formatDate(session.member.joined_at)}
                {session.member.status !== 'active' ? ` · ${session.member.status}` : ''}
              </p>
            </div>
          </div>
          <div className="csf-actions" data-csf-tour="dashboard-actions">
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
        <div className="csf-stats">
          <div className="csf-stat"><b>{participations?.length ?? 0}</b><span>Participations</span></div>
          <div className="csf-stat"><b>{totals.played}</b><span>Matchs joués</span></div>
          <div className="csf-stat"><b>{totals.wins}</b><span>Victoires</span></div>
          <div className="csf-stat"><b>{titles}</b><span>Titres</span></div>
          <div className="csf-stat"><b>{unread}</b><span>Notifications</span></div>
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
                    {!notification.read_at ? <StatusBadge status="live" /> : null}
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
          {!awards || awards.length === 0 ? (
            <Empty>Vos trophées apparaîtront ici après la clôture des saisons.</Empty>
          ) : (
            <div className="csf-trophy-grid">
              {awards.map((award) => {
                const trophy = award.csf_trophies as { name?: string; category?: string } | null;
                const season = award.csf_seasons as { label?: string } | null;
                return (
                  <div key={award.id} className="csf-trophy">
                    <span className="csf-trophy-code">{trophy?.category ?? 'distinction'}</span>
                    <span className="csf-trophy-name">{trophy?.name ?? 'Trophée'}</span>
                    <span className="csf-trophy-meta">Saison {season?.label ?? '—'} · {formatDate(award.awarded_at)}</span>
                  </div>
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
