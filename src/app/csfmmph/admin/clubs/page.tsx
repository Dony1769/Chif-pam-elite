import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ClubLogoField } from '@/components/csfmmph/ClubLogoField';
import { CsfLogo, Empty, SectionHead, StatusBadge } from '@/components/csfmmph/ui';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import type { CsfClub } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { saveClubAction } from '../../competition-actions';
import { syncAllClubLogosAction } from '../../club-logo-actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Catalogue des clubs' };

function ClubFields({ club }: { club?: CsfClub }) {
  return (
    <>
      {club ? <input type="hidden" name="id" value={club.id} /> : null}
      <div className="csf-form-row">
        <div className="csf-field"><label className="csf-label">Slug</label><input className="csf-input" name="slug" required defaultValue={club?.slug ?? ''} pattern="[a-z0-9-]{3,80}" /></div>
        <div className="csf-field"><label className="csf-label">Nom</label><input className="csf-input" name="name" required defaultValue={club?.name ?? ''} maxLength={100} /></div>
        <div className="csf-field"><label className="csf-label">Nom court</label><input className="csf-input" name="shortName" defaultValue={club?.short_name ?? ''} maxLength={30} /></div>
      </div>
      <div className="csf-form-row">
        <div className="csf-field"><label className="csf-label">Pays</label><input className="csf-input" name="country" defaultValue={club?.country ?? 'Haïti'} maxLength={60} /></div>
        <div className="csf-field"><label className="csf-label">Championnat du club</label><input className="csf-input" name="leagueName" defaultValue={club?.league_name ?? ''} maxLength={80} /></div>
        <div className="csf-field"><label className="csf-label">Référence externe</label><input className="csf-input" name="externalRef" defaultValue={club?.external_ref ?? ''} maxLength={80} /></div>
      </div>
      <div className="csf-form-row">
        <div className="csf-field"><label className="csf-label">Couleur principale</label><input className="csf-input" name="primaryColor" defaultValue={club?.primary_color ?? ''} maxLength={20} placeholder="#123456" /></div>
        <div className="csf-field"><label className="csf-label">Couleur secondaire</label><input className="csf-input" name="secondaryColor" defaultValue={club?.secondary_color ?? ''} maxLength={20} placeholder="#f5c542" /></div>
      </div>
      <ClubLogoField initialPath={club?.logo_path ?? ''} />
      <label className="csf-check"><input type="checkbox" name="active" defaultChecked={club?.active ?? true} /> Club actif</label>
    </>
  );
}

export default async function ClubsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!session.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const { data: clubs } = await supabase.from('csf_clubs').select('*').order('name');

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Clubs</div>
            <h1 className="csf-h1">Catalogue officiel</h1>
            <p className="csf-small csf-muted">Les players choisissent une équipe réelle dans ce catalogue. Un club déjà pourvu d’un logo l’applique automatiquement à chaque participation.</p>
          </div>
          <div className="csf-spread">
            <ActionForm action={syncAllClubLogosAction}>
              <button className="csf-btn csf-btn--ghost" type="submit">Synchroniser les logos</button>
            </ActionForm>
            <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Administration</Link>
          </div>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="club-form">
        <SectionHead kicker="Nouveau club" title="Ajouter un club" />
        <ActionForm className="csf-card csf-form" action={saveClubAction}>
          <ClubFields />
          <button className="csf-btn csf-btn--gold" type="submit">Enregistrer le club</button>
        </ActionForm>
      </section>

      <section className="csf-section" data-csf-tour="club-library">
        <SectionHead kicker="Bibliothèque" title={`${clubs?.length ?? 0} club(s)`} />
        {!clubs || clubs.length === 0 ? (
          <Empty>Ajoutez les clubs réels avant d’ouvrir les candidatures.</Empty>
        ) : (
          <div className="csf-grid">
            {(clubs as CsfClub[]).map((club) => (
              <div key={club.id} className="csf-card">
                <div className="csf-card-head">
                  <div className="csf-team">
                    <CsfLogo path={club.logo_path} name={club.short_name || club.name} bucket={CSF_BUCKETS.clubLogos} size="lg" />
                    <div>
                      <h3 className="csf-card-title">{club.name}</h3>
                      <span className="csf-small csf-muted">{club.country || '—'} · {club.league_name || '—'}</span>
                    </div>
                  </div>
                  <StatusBadge status={club.active ? 'active' : 'archived'} />
                </div>
                <details>
                  <summary className="csf-small csf-gold" style={{ cursor: 'pointer' }}>Modifier</summary>
                  <ActionForm className="csf-form" action={saveClubAction} style={{ marginTop: 12 }}>
                    <ClubFields club={club} />
                    <button className="csf-btn csf-btn--ghost" type="submit">Mettre à jour</button>
                  </ActionForm>
                </details>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
