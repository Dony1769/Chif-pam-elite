import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { SectionHead } from '@/components/csfmmph/ui';
import {
  closeBallonDorAction,
  openBallonDorAction,
  publishBallonDorAction,
} from '@/app/csfmmph/ballon-dor-actions';
import { formatRating } from '@/lib/csfmmph/ratings';
import { loadBallonDorPage, loadNominees } from '@/server/csfmmph/ballon-dor';
import { requireCsfPrincipal } from '@/server/csfmmph/session';

export const metadata: Metadata = {
  title: 'Ballon d’Or · Administration',
  robots: { index: false, follow: false },
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'En préparation',
  voting: 'Vote ouvert',
  closed: 'Vote clos',
  published: 'Publié',
};

export default async function AdminBallonDorPage() {
  await requireCsfPrincipal();
  const [{ current, history }, nominees] = await Promise.all([loadBallonDorPage(), loadNominees()]);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Distinction</div>
            <h1 className="csf-h1">Ballon d’Or</h1>
            <p className="csf-lead">
              Les dix nommés sont calculés depuis les notes des championnats principaux et de la
              Ligue des Champions. Le vote dure sept jours ; le dépouillement est pondéré par le
              rôle de chaque électeur.
            </p>
          </div>
          <Link href="/csfmmph/ballon-dor" className="csf-btn csf-btn--ghost">Voir la page publique</Link>
        </div>
      </section>

      <section className="csf-section">
        <SectionHead
          kicker={current ? `Édition ${current.editionNo} · ${STATUS_LABEL[current.status] ?? current.status}` : 'Aucune édition'}
          title={current ? current.label : 'Ouvrir la première édition'}
        />

        {current ? (
          <>
            <div className="csf-bd-admin">
              <div className="csf-bd-admin__stat">
                <span>Bulletins</span>
                <b>{current.ballots}</b>
              </div>
              <div className="csf-bd-admin__stat">
                <span>Clôture</span>
                <b>{current.closesAt ? new Date(current.closesAt).toLocaleDateString('fr-FR') : '—'}</b>
              </div>
              <div className="csf-bd-admin__stat">
                <span>Lauréat</span>
                <b>{current.winnerNickname ?? '—'}</b>
              </div>
            </div>

            {current.tally.length > 0 ? (
              <ol className="csf-bd-list">
                {current.tally.map((row, index) => (
                  <li key={row.memberId} className={`csf-bd-list__row${index === 0 ? ' is-first' : ''}`}>
                    <span className="csf-bd-list__rank">{index + 1}</span>
                    <span className="csf-bd-list__id">
                      <b>{row.nickname}</b>
                      <small>
                        {row.firsts} première(s) · players {row.playerPoints} · ADM {row.adminPoints} · principaux {row.principalPoints}
                      </small>
                    </span>
                    <span className="csf-bd-list__note">{row.points.toFixed(2)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="csf-note">Aucun bulletin pour l’instant.</p>
            )}

            <p className="csf-ch-note csf-ch-note--muted">
              Tout est automatique : la clôture suit l’échéance du vote, le dépouillement et la
              publication s’enchaînent, et l’édition suivante s’ouvre dès que la saison européenne
              est terminée. Les boutons ci-dessous ne servent qu’en secours.
            </p>

            <div className="csf-admin-toolbar">
              {current.status === 'voting' ? (
                <ActionForm
                  action={closeBallonDorAction}
                  confirm={{
                    title: 'Clore le vote ?',
                    details: [{ label: 'Bulletins', value: String(current.ballots) }],
                    note: 'Le dépouillement s’ouvre immédiatement.',
                    confirmLabel: 'Clore le vote',
                  }}
                >
                  <input type="hidden" name="editionId" value={current.id} />
                  <button type="submit" className="csf-btn csf-btn--ghost">Clore le vote</button>
                </ActionForm>
              ) : null}

              {current.status === 'closed' ? (
                <ActionForm
                  action={publishBallonDorAction}
                  confirm={{
                    title: 'Publier le lauréat ?',
                    details: [{ label: 'Lauréat', value: current.tally[0]?.nickname ?? '—' }],
                    note: 'La publication est définitive : elle ne se retire pas.',
                    confirmLabel: 'Publier',
                  }}
                >
                  <input type="hidden" name="editionId" value={current.id} />
                  <button type="submit" className="csf-btn csf-btn--primary">Publier le lauréat</button>
                </ActionForm>
              ) : null}

              {current.status === 'published' ? (
                <p className="csf-note">
                  Édition publiée{current.publishedAt ? ` le ${new Date(current.publishedAt).toLocaleDateString('fr-FR')}` : ''}.
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <ActionForm action={openBallonDorAction} className="csf-form" resetOnSuccess>
            <label className="csf-field">
              <span>Libellé</span>
              <input name="label" placeholder="Ballon d’Or 2026" />
            </label>
            <label className="csf-field">
              <span>Durée du vote (jours)</span>
              <input name="days" type="number" min={1} max={30} defaultValue={7} />
            </label>
            <button type="submit" className="csf-btn csf-btn--primary" disabled={nominees.candidates.length < 10}>
              Ouvrir le vote ({nominees.candidates.length}/10 nommés disponibles)
            </button>
            <p className="csf-note">
              Les nommés sont figés à l’ouverture : les notes continuent d’évoluer pendant le vote
              sans changer la liste.
            </p>
          </ActionForm>
        )}
      </section>

      <section className="csf-section">
        <SectionHead kicker="Nommés du moment" title="Les dix meilleures notes" />
        <ol className="csf-bd-list">
          {nominees.candidates.map((candidate, index) => (
            <li key={candidate.participationId} className="csf-bd-list__row">
              <span className="csf-bd-list__rank">{index + 1}</span>
              <span className="csf-bd-list__id">
                <b>{candidate.name}</b>
                <small>{candidate.clubName ?? 'Sans club'} · {candidate.summary.matches} match(s)</small>
              </span>
              <span className="csf-bd-list__note">{formatRating(candidate.summary.average)}</span>
            </li>
          ))}
        </ol>
      </section>

      {history.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Historique" title="Éditions passées" />
          <div className="csf-grid">
            {history.map((edition) => (
              <article key={edition.id} className="csf-card">
                <div className="csf-kicker">{STATUS_LABEL[edition.status] ?? edition.status}</div>
                <h3 className="csf-card-title">{edition.label}</h3>
                <p className="csf-card-text">
                  {edition.winnerNickname ? `Lauréat : ${edition.winnerNickname}` : `${edition.ballots} bulletin(s)`}
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
