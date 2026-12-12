import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfStaff } from '@/server/csfmmph/session';
import { saveAnnouncementAction } from '../../actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Actualités · Administration', robots: { index: false, follow: false } };

export default async function AdminAnnouncementsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  await requireCsfStaff();
  const supabase = await csfServerClient();
  const { data: announcements } = await supabase
    .from('csf_announcements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Publications</div>
            <h1 className="csf-h1">Actualités officielles</h1>
            <p className="csf-small csf-muted">Publiez les annonces, ouvertures, résultats et communiqués de la direction.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="announcement-form">
        <SectionHead kicker="Rédaction" title="Nouvelle publication" />
        <ActionForm className="csf-card csf-form" action={saveAnnouncementAction}>
          <input type="hidden" name="redirectTo" value="/csfmmph/admin/announcements" />
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="newsSlug">Slug</label>
              <input className="csf-input" id="newsSlug" name="slug" required pattern="[a-z0-9-]{3,80}" />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="category">Catégorie</label>
              <select className="csf-select" id="category" name="category" defaultValue="official">
                <option value="official">Officiel</option>
                <option value="competition">Compétition</option>
                <option value="result">Résultat</option>
                <option value="champion">Champion</option>
                <option value="rules">Règlement</option>
              </select>
            </div>
          </div>
          <div className="csf-field">
            <label className="csf-label" htmlFor="newsTitle">Titre</label>
            <input className="csf-input" id="newsTitle" name="title" required maxLength={140} />
          </div>
          <div className="csf-field">
            <label className="csf-label" htmlFor="excerpt">Chapeau</label>
            <input className="csf-input" id="excerpt" name="excerpt" maxLength={240} />
          </div>
          <div className="csf-field">
            <label className="csf-label" htmlFor="body">Contenu</label>
            <textarea className="csf-textarea" id="body" name="body" required />
          </div>
          <div className="csf-field">
            <label className="csf-label" htmlFor="status">Statut</label>
            <select className="csf-select" id="status" name="status" defaultValue="draft">
              <option value="draft">Brouillon</option>
              <option value="published">Publié</option>
            </select>
          </div>
          <button className="csf-btn csf-btn--gold" type="submit">Enregistrer</button>
        </ActionForm>
      </section>

      <section className="csf-section" data-csf-tour="announcement-list">
        <SectionHead kicker="Publications" title={`${announcements?.length ?? 0} publication(s)`} />
        {!announcements || announcements.length === 0 ? (
          <Empty>Aucune publication.</Empty>
        ) : (
          <div className="csf-admin-list">
            {announcements.map((item) => (
              <div key={item.id} className="csf-admin-list__row">
                <span>
                  <b>{item.title}</b>
                  <small>{item.category} · {formatDate(item.created_at)}</small>
                </span>
                <StatusBadge status={item.status} />
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
