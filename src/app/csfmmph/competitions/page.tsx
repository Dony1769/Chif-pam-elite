import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { listChampionships, listClubs, listMemberApplications, listSeasons } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import { submitApplicationAction } from '../competition-actions';

export const metadata: Metadata = { title: 'Compétitions ouvertes' };

export default async function CompetitionsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await getCsfSession();
  const [championships, seasons, clubs, applications] = await Promise.all([
    listChampionships(),
    listSeasons(),
    listClubs(),
    session ? listMemberApplications(session.member.id) : Promise.resolve([]),
  ]);
  const openSeasons = seasons.filter((season) => season.status === 'registration');
  const activeApplications = new Map(applications.filter((app) => app.status !== 'withdrawn').map((app) => [app.season_id, app]));

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-kicker">Compétitions</div>
        <h1 className="csf-h1">Inscriptions ouvertes</h1>
        <p className="csf-lead">Choisissez une compétition, présentez votre club et rejoignez le prochain chapitre.</p>
      </section>
      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="competitions-list">
        <SectionHead kicker="Saisons" title={`${openSeasons.length} inscription(s)`} />
        {openSeasons.length === 0 ? <Empty>Aucune inscription ouverte actuellement.</Empty> : (
          <div className="csf-grid">
            {openSeasons.map((season) => {
              const championship = championships.find((item) => item.id === season.championship_id);
              const application = activeApplications.get(season.id);
              return (
                <div key={season.id} className="csf-card">
                  <div className="csf-card-head">
                    <div>
                      <div className="csf-kicker">{championship?.name ?? 'Compétition'}</div>
                      <h3 className="csf-card-title">{season.label}</h3>
                    </div>
                    <StatusBadge status={season.status} />
                  </div>
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">{season.participant_count} participant(s)</span>
                    <span className="csf-small csf-muted">{formatDate(season.start_date)}</span>
                  </div>
                  {!session ? (
                    <Link href="/csfmmph/login" className="csf-btn csf-btn--gold">Se connecter pour candidater</Link>
                  ) : application ? (
                    <div className="csf-alert">{application.status === 'pending' ? 'Candidature en attente de décision.' : `Candidature : ${application.status}.`}</div>
                  ) : (
                    <form className="csf-form" action={submitApplicationAction}>
                      <input type="hidden" name="seasonId" value={season.id} />
                      <div className="csf-field">
                        <label className="csf-label" htmlFor={`club-${season.id}`}>Club réel</label>
                        <select className="csf-select" id={`club-${season.id}`} name="clubId">
                          <option value="">Sans club</option>
                          {clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
                        </select>
                      </div>
                      <div className="csf-field">
                        <label className="csf-label" htmlFor={`message-${season.id}`}>Message (facultatif)</label>
                        <input className="csf-input" id={`message-${season.id}`} name="message" maxLength={300} />
                      </div>
                      <button className="csf-btn csf-btn--gold" type="submit">Déposer ma candidature</button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
