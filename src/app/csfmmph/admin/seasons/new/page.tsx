import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionHead } from '@/components/csfmmph/ui';
import type { CsfChampionship } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { createSeasonV2Action } from '../../../competition-actions';

export const metadata: Metadata = { title: 'Nouvelle saison · Administration', robots: { index: false, follow: false } };

export default async function NewSeasonPage() {
  await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const [{ data: championships }, { data: formats }, { data: versions }] = await Promise.all([
    supabase.from('csf_championships').select('*').order('name'),
    supabase.from('csf_championship_formats').select('*').order('name'),
    supabase.from('csf_format_versions').select('*').order('version', { ascending: false }),
  ]);
  const championshipList = (championships ?? []) as CsfChampionship[];

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Saisons</div>
            <h1 className="csf-h1">Nouvelle saison</h1>
            <p className="csf-small csf-muted">Une saison conserve ses propres participants, matchs, statistiques et archives.</p>
          </div>
          <Link href="/csfmmph/admin/championships" className="csf-btn csf-btn--ghost">Retour aux championnats</Link>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="admin-season-form">
        <SectionHead kicker="Étape 2" title="Paramètres de l’édition" />
        <form className="csf-card csf-form" action={createSeasonV2Action}>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="championshipId">Championnat</label>
              <select className="csf-select" id="championshipId" name="championshipId" required>
                {championshipList.map((championship) => (
                  <option key={championship.id} value={championship.id}>{championship.name}</option>
                ))}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="formatVersionId">Format</label>
              <select className="csf-select" id="formatVersionId" name="formatVersionId" required>
                {(versions ?? []).map((version) => {
                  const format = (formats ?? []).find((item) => item.id === version.format_id);
                  return (
                    <option key={version.id} value={version.id}>
                      {format?.name ?? 'Format'} · v{version.version}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="label">Nom de la saison</label>
              <input className="csf-input" id="label" name="label" required placeholder="2026" maxLength={20} />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="startDate">Début</label>
              <input className="csf-input" id="startDate" name="startDate" type="date" />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="endDate">Fin</label>
              <input className="csf-input" id="endDate" name="endDate" type="date" />
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="editionNo">Édition</label>
              <input className="csf-input" id="editionNo" name="editionNo" maxLength={20} placeholder="2026" />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="minParticipants">Minimum</label>
              <input className="csf-input" id="minParticipants" name="minParticipants" type="number" min={2} defaultValue={2} />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="maxParticipants">Maximum</label>
              <input className="csf-input" id="maxParticipants" name="maxParticipants" type="number" min={2} placeholder="64" />
            </div>
          </div>
          <div className="csf-row">
            <label className="csf-check"><input type="checkbox" name="teamSelection" defaultChecked /> Sélection de club obligatoire</label>
            <label className="csf-check"><input type="checkbox" name="waitlist" defaultChecked /> Liste d’attente</label>
            <label className="csf-check"><input type="checkbox" name="duplicateClubs" /> Clubs dupliqués autorisés</label>
            <label className="csf-check"><input type="checkbox" name="requiresApproval" defaultChecked /> Validation ADM requise</label>
            <label className="csf-check"><input type="checkbox" name="autoAccept" /> Acceptation automatique</label>
          </div>
          <button className="csf-btn csf-btn--gold" type="submit">Créer la saison</button>
        </form>
      </section>
    </>
  );
}
