import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import { StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { isBarrage, isChampionsLeague } from '@/lib/csfmmph/cycle';
import {
  getSeason, getSeasonRegistration, listChampionships, listMemberApplications,
  listSeasonAvailableClubs, listSeasonClubs,
} from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import { csfServerClient } from '@/server/csfmmph/client';
import { activeEngagement, engagementMessage, engagementTitle } from '@/server/csfmmph/eligibility';
import { submitApplicationAction, withdrawApplicationAction } from '../../competition-actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Candidature' };

const APPLICATION_COPY: Record<string, string> = {
  pending: 'La direction examine votre dossier. Vous recevrez une notification dès la décision.',
  waitlisted: 'Vous êtes sur la liste d’attente. Une place peut se libérer avant la clôture.',
  accepted: 'Votre place est confirmée pour cette saison.',
  rejected: 'Votre candidature n’a pas été retenue.',
  expired: 'Votre candidature a expiré avant la clôture.',
};

export default async function CompetitionApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { seasonId } = await params;
  const { ok, error } = await searchParams;

  const season = await getSeason(seasonId);
  if (!season) notFound();

  const session = await getCsfSession();
  const supabase = session ? await csfServerClient() : null;
  const [championships, registration, applications] = await Promise.all([
    listChampionships(),
    getSeasonRegistration(season.id),
    session && supabase ? listMemberApplications(session.member.id, supabase) : Promise.resolve([]),
  ]);
  const engagement = session && supabase
    ? await activeEngagement(supabase, season.id, session.member.id)
    : null;
  const championship = championships.find((item) => item.id === season.championship_id) ?? null;
  const currentApplication = applications.find(
    (application) => application.season_id === season.id && application.status !== 'withdrawn',
  );
  const publishedClubs = registration?.team_selection_enabled ? await listSeasonClubs(season.id) : [];
  const clubs = registration?.team_selection_enabled ? await listSeasonAvailableClubs(season.id) : [];
  const champions = championship ? isChampionsLeague(championship) : false;
  const barrage = championship ? isBarrage(championship) : false;
  const isOpen = season.status === 'registration' && !champions && !barrage;
  const backHref = `/csfmmph/competitions/${season.id}`;

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <Breadcrumbs items={[
          { href: '/csfmmph/competitions', label: 'Compétitions' },
          ...(championship ? [{ href: `/csfmmph/championships/${championship.slug}`, label: championship.name }] : []),
          { label: 'Candidature' },
        ]} />
        <div className="csf-kicker">{championship?.name ?? 'Compétition'}</div>
        <h1 className="csf-h1">Saison <span className="csf-figure">{season.label}</span></h1>
        <div className="csf-stats" style={{ marginTop: 16 }}>
          <div className="csf-stat">
            <b>{season.participant_count}{registration?.max_participants ? ` / ${registration.max_participants}` : ''}</b>
            <span>Places</span>
          </div>
          <div className="csf-stat">
            <b>{formatDate(registration?.registration_closes_at ?? season.start_date)}</b>
            <span>Clôture</span>
          </div>
          <div className="csf-stat"><b><StatusBadge status={season.status} /></b><span>Statut</span></div>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section">
        {barrage ? (
          <div className="csf-card">
            <h2 className="csf-h3">Compétition réservée aux qualifiés</h2>
            <p className="csf-card-text">
              Le {championship?.name} réunit le 5e de chaque ligue. Les 4 premiers rejoignent la Ligue des
              Champions. Aucune candidature n’est possible : les places sont attribuées à la clôture des
              championnats.
            </p>
            <Link href="/csfmmph/competitions" className="csf-btn csf-btn--ghost">Retour aux compétitions</Link>
          </div>
        ) : champions ? (
          <div className="csf-card">
            <h2 className="csf-h3">Candidatures fermées</h2>
            <p className="csf-card-text">
              La {championship?.name} réunit les qualifiés de la saison. Les places sont attribuées à la
              clôture, ou ajoutées par un ADM principal.
            </p>
            <Link href="/csfmmph/competitions" className="csf-btn csf-btn--ghost">Retour aux compétitions</Link>
          </div>
        ) : currentApplication ? (
          <div className="csf-card">
            <div className="csf-spread">
              <div>
                <div className="csf-kicker">Votre candidature</div>
                <h2 className="csf-h3">Dossier enregistré</h2>
              </div>
              <StatusBadge status={currentApplication.status} />
            </div>
            <p className="csf-card-text">
              {APPLICATION_COPY[currentApplication.status] ?? 'Votre dossier est enregistré.'}
            </p>
            <div className="csf-row">
              <Link href={`/csfmmph/seasons/${season.id}`} className="csf-btn csf-btn--ghost">Voir la saison</Link>
              {currentApplication.status === 'pending' || currentApplication.status === 'waitlisted' ? (
                <ActionForm action={withdrawApplicationAction}>
                  <input type="hidden" name="applicationId" value={currentApplication.id} />
                  <input type="hidden" name="next" value={backHref} />
                  <button className="csf-btn csf-btn--danger" type="submit">Retirer ma candidature</button>
                </ActionForm>
              ) : null}
            </div>
          </div>
        ) : engagement ? (
          <div className="csf-card">
            <div className="csf-kicker">Une seule candidature à la fois</div>
            <h2 className="csf-h3">{engagementTitle(engagement)}</h2>
            <p className="csf-card-text">{engagementMessage(engagement)}</p>
            <div className="csf-row">
              <Link href={`/csfmmph/seasons/${engagement.seasonId}`} className="csf-btn csf-btn--ghost">
                Voir ma saison
              </Link>
              <Link href="/csfmmph/competitions" className="csf-btn csf-btn--ghost">Autres compétitions</Link>
            </div>
          </div>
        ) : !isOpen ? (
          <div className="csf-card">
            <h2 className="csf-h3">Inscriptions fermées</h2>
            <p className="csf-card-text">Cette saison n’accepte plus de candidatures.</p>
            <Link href={`/csfmmph/seasons/${season.id}`} className="csf-btn csf-btn--ghost">Voir la saison</Link>
          </div>
        ) : registration?.team_selection_enabled && publishedClubs.length === 0 ? (
          <div className="csf-card">
            <h2 className="csf-h3">Clubs en préparation</h2>
            <p className="csf-card-text">
              La direction n’a pas encore publié la liste des clubs de cette saison. Réessayez bientôt.
            </p>
          </div>
        ) : registration?.team_selection_enabled && clubs.length === 0 ? (
          <div className="csf-card">
            <h2 className="csf-h3">Tous les clubs sont déjà attribués</h2>
            <p className="csf-card-text">
              Chaque club ne peut être choisi que par un seul joueur. Tous les clubs de cette saison ont trouvé
              preneur : candidatez dans un autre championnat ou attendez une place libérée.
            </p>
            <Link href="/csfmmph/competitions" className="csf-btn csf-btn--ghost">Voir les autres compétitions</Link>
          </div>
        ) : !session ? (
          <div className="csf-card">
            <h2 className="csf-h3">Connectez-vous pour candidater</h2>
            <p className="csf-card-text">Votre candidature est liée à votre profil de player CSFMMPH.</p>
            <Link href={`/csfmmph/login?next=${encodeURIComponent(backHref)}`} className="csf-btn csf-btn--gold">
              Se connecter
            </Link>
          </div>
        ) : (
          <ActionForm className="csf-card csf-form" action={submitApplicationAction} data-csf-tour="application-form">
            <input type="hidden" name="seasonId" value={season.id} />
            <input type="hidden" name="next" value={backHref} />
            <h2 className="csf-h3">Votre candidature</h2>
            {clubs.length > 0 ? (
              <div className="csf-field">
                <label className="csf-label" htmlFor="clubId">
                  Club · {clubs.length} disponible{clubs.length > 1 ? 's' : ''}
                </label>
                <select className="csf-select" id="clubId" name="clubId" required>
                  <option value="">Choisir un club</option>
                  {clubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
                </select>
              </div>
            ) : null}
            {registration?.team_selection_enabled ? (
              <p className="csf-hint">
                Un club ne peut être choisi que par un seul joueur : la liste ne montre que les clubs encore libres.
              </p>
            ) : null}
            <div className="csf-field">
              <label className="csf-label" htmlFor="message">Message (facultatif)</label>
              <textarea className="csf-textarea" id="message" name="message" maxLength={300} rows={3} />
            </div>
            <button className="csf-btn csf-btn--gold" type="submit">Envoyer ma candidature</button>
          </ActionForm>
        )}
      </section>
    </>
  );
}
