import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { SectionHead } from '@/components/csfmmph/ui';
import { formatSummary } from '@/lib/csfmmph/specials';
import type { CsfSeason } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { listSpecialEditions, supercupSelection, type SpecialEdition } from '@/server/csfmmph/specials';
import { generateSupercupAction, openSpecialEditionAction } from '../../special-actions';

export const metadata: Metadata = { title: 'Compétitions spéciales · Administration', robots: { index: false, follow: false } };

const STATUS_LABEL: Record<string, string> = {
  draft: 'Préparation',
  registration: 'Inscriptions',
  scheduled: 'Calendrier prêt',
  running: 'En cours',
  ready_to_close: 'Prête à clôturer',
  suspended: 'Suspendue',
  completed: 'Terminée',
  archived: 'Archivée',
};

function openEdition(edition: SpecialEdition): CsfSeason | null {
  return edition.open;
}

export default async function AdminSpecialsPage() {
  await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const editions = await listSpecialEditions();
  const supercup = editions.find((edition) => edition.definition.automatic) ?? null;
  const selection = supercup ? await supercupSelection(supabase) : null;

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Hors cycle</div>
            <h1 className="csf-h1">Compétitions spéciales</h1>
            <p className="csf-small csf-muted">
              Aucune saison à attendre : ouvrez une édition quand vous voulez. Elle se ferme seule
              dès que tous les matchs sont validés.
            </p>
          </div>
          <Link href="/csfmmph/admin/championships" className="csf-btn csf-btn--ghost">Championnats</Link>
        </div>
      </section>

      <section className="csf-section">
        <SectionHead kicker="Six compétitions" title="Formats par défaut" />
        <div className="csf-admin-championships">
          {editions.map((edition) => {
            const season = openEdition(edition);
            const { definition, championship } = edition;
            const plan = (season?.settings_snapshot ?? definition.defaultPlan()) as Parameters<typeof formatSummary>[0];
            return (
              <article key={definition.slug} className="csf-admin-championship csf-special-card">
                <div className="csf-admin-championship__head">
                  <b>{definition.name}</b>
                  <span className={`csf-special-card__badge is-${definition.category}`}>
                    {definition.category === 'world' ? 'Monde' : 'Spéciale'}
                  </span>
                </div>
                <p className="csf-card-text">{championship.description}</p>
                <div className="csf-admin-championship__meta">
                  <span>{season ? formatSummary(plan) : definition.summary}</span>
                </div>
                <div className="csf-admin-championship__meta">
                  <span>{definition.pool === 'nations' ? 'Sélections' : definition.pool === 'champions' ? 'Champions' : 'Clubs'}</span>
                  <span>{edition.seasons.length} édition(s)</span>
                </div>

                {season ? (
                  <div className="csf-special-card__live">
                    <span className="csf-cycle-pill">{STATUS_LABEL[season.status] ?? season.status}</span>
                    <span className="csf-small csf-muted">{season.label}</span>
                    <Link
                      href={`/csfmmph/admin/championships/${championship.id}?season=${season.id}`}
                      className="csf-btn csf-btn--ghost csf-btn--sm"
                    >
                      Gérer
                    </Link>
                  </div>
                ) : definition.automatic ? (
                  <ActionForm
                    action={generateSupercupAction}
                    className="csf-special-card__form"
                    confirm={{
                      title: 'Générer la Supercoupe ?',
                      body: 'Une édition est créée avec les six champions désignés, les groupes et le calendrier sont générés immédiatement.',
                      details: (selection?.slots ?? []).map((slot) => ({
                        label: slot.label,
                        value: slot.clubName ?? 'à définir',
                      })),
                      confirmLabel: 'Générer l’édition',
                      note: 'La Supercoupe se génère aussi automatiquement après la clôture des ligues.',
                    }}
                  >
                    {selection && selection.slots.length > 0 ? (
                      <ul className="csf-special-card__slots">
                        {selection.slots.map((slot) => (
                          <li key={slot.key}>
                            <b>{slot.clubName ?? 'Club à définir'}</b>
                            <span>{slot.label}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {selection && selection.missing.length > 0 ? (
                      <p className="csf-hint">En attente : {selection.missing.join(' · ')}.</p>
                    ) : null}
                    <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">
                      Générer la Supercoupe
                    </button>
                  </ActionForm>
                ) : (
                  <ActionForm
                    action={openSpecialEditionAction}
                    className="csf-special-card__form"
                    confirm={{
                      title: `Ouvrir une édition de ${definition.name} ?`,
                      body: 'L’édition passe en inscriptions avec le format réglé ci-dessus. Elle se fermera d’elle-même au dernier match validé.',
                      details: [
                        { label: 'Compétition', value: definition.name },
                        { label: 'Format par défaut', value: definition.summary },
                        { label: 'Tableau des équipes', value: definition.pool === 'nations' ? 'sélections nationales' : 'clubs' },
                        { label: 'Éditions existantes', value: edition.seasons.length },
                      ],
                      confirmLabel: 'Ouvrir l’édition',
                      note: 'Vérifiez le format et les dates avant de confirmer : une édition ouverte ne se supprime pas.',
                    }}
                  >
                    <input type="hidden" name="slug" value={definition.slug} />
                    {definition.customizable ? (
                      <details className="csf-special-card__builder">
                        <summary>Régler le format de cette édition</summary>
                        <div className="csf-form-row">
                          <div className="csf-field">
                            <label className="csf-label" htmlFor={`${definition.slug}-teams`}>Équipes</label>
                            <input className="csf-input" id={`${definition.slug}-teams`} name="teams" type="number" min={4} max={64} defaultValue={definition.capacity} />
                          </div>
                          <div className="csf-field">
                            <label className="csf-label" htmlFor={`${definition.slug}-groups`}>Groupes</label>
                            <input className="csf-input" id={`${definition.slug}-groups`} name="groups" type="number" min={2} max={16} defaultValue={2} />
                          </div>
                        </div>
                        <div className="csf-form-row">
                          <div className="csf-field">
                            <label className="csf-label" htmlFor={`${definition.slug}-qualifiers`}>Qualifiés / groupe</label>
                            <input className="csf-input" id={`${definition.slug}-qualifiers`} name="qualifiers" type="number" min={1} max={4} defaultValue={2} />
                          </div>
                          <div className="csf-field">
                            <label className="csf-label" htmlFor={`${definition.slug}-thirds`}>Meilleurs troisièmes</label>
                            <input className="csf-input" id={`${definition.slug}-thirds`} name="bestThirds" type="number" min={0} max={8} defaultValue={0} />
                          </div>
                        </div>
                        <label className="csf-check"><input type="checkbox" name="doubleRound" /> Aller-retour en phase de groupes</label>
                        <label className="csf-check"><input type="checkbox" name="knockout" defaultChecked /> Phase éliminatoire</label>
                        <label className="csf-check"><input type="checkbox" name="thirdPlace" /> Match pour la 3e place</label>
                        <p className="csf-hint">
                          La phase éliminatoire se joue en match unique (tirs au but si nécessaire).
                        </p>
                      </details>
                    ) : null}
                    <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">
                      Ouvrir une édition
                    </button>
                  </ActionForm>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}
