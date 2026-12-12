import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionHead } from '@/components/csfmmph/ui';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { createChampionshipV2Action } from '../../../competition-actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Nouveau championnat · Administration', robots: { index: false, follow: false } };

export default async function NewChampionshipPage() {
  await requireCsfPrincipal();

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Compétitions</div>
            <h1 className="csf-h1">Nouveau championnat</h1>
            <p className="csf-small csf-muted">Créez l’institution permanente. Les saisons seront ajoutées ensuite.</p>
          </div>
          <Link href="/csfmmph/admin/championships" className="csf-btn csf-btn--ghost">Retour aux championnats</Link>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="admin-championship-form">
        <SectionHead kicker="Étape 1" title="Identité de la compétition" />
        <ActionForm className="csf-card csf-form" action={createChampionshipV2Action}>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="slug">Identifiant (slug)</label>
              <input className="csf-input" id="slug" name="slug" required pattern="[a-z0-9-]{3,60}" placeholder="csfmmph-ligue-1" />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="shortName">Nom court</label>
              <input className="csf-input" id="shortName" name="shortName" maxLength={20} placeholder="Ligue 1" />
            </div>
          </div>
          <div className="csf-field">
            <label className="csf-label" htmlFor="name">Nom officiel</label>
            <input className="csf-input" id="name" name="name" required maxLength={120} placeholder="CSFMMPH Ligue 1" />
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="kind">Catégorie</label>
              <select className="csf-select" id="kind" name="kind" defaultValue="league">
                <option value="league">Championnat</option>
                <option value="cup">Coupe</option>
                <option value="special">Compétition spéciale</option>
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="tier">Niveau</label>
              <input className="csf-input" id="tier" name="tier" type="number" min={1} max={10} placeholder="1" />
              <span className="csf-hint">Niveau 1 = championnat principal. Un player ne peut en disputer qu’un par saison.</span>
            </div>
            <label className="csf-check"><input type="checkbox" name="isPermanent" defaultChecked /> Championnat permanent</label>
          </div>
          <div className="csf-field">
            <label className="csf-label" htmlFor="description">Description</label>
            <textarea className="csf-textarea" id="description" name="description" maxLength={600} />
          </div>
          <button className="csf-btn csf-btn--gold" type="submit">Créer le championnat</button>
        </ActionForm>
      </section>
    </>
  );
}
