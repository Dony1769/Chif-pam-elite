import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { SectionHead } from '@/components/csfmmph/ui';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { getCsfSession } from '@/server/csfmmph/session';

export const metadata: Metadata = { title: 'Inviter un player' };

export default async function InvitePage() {
  const session = await getCsfSession();
  const invitePath = session
    ? `/csfmmph/register?ref=${encodeURIComponent(session.member.community_code)}`
    : '/csfmmph/register';
  const inviteUrl = csfAbsoluteUrl(invitePath);
  const invitation = session
    ? `${session.member.nickname} vous invite à rejoindre CSFMMPH, la communauté FC Mobile d’Haïti.`
    : 'Rejoignez CSFMMPH, la communauté FC Mobile d’Haïti.';

  return (
    <>
      <PageHero
        eyebrow="Croissance de la communauté"
        title="Inviter un player."
        description="Chaque nouveau player agrandit l’histoire commune. Envoyez une invitation directe ou partagez le lien d’inscription."
        breadcrumbs={[{ label: 'Inviter un player' }]}
        actions={(
          <ShareLinks
            url={inviteUrl}
            title={session ? `Invitation de ${session.member.nickname}` : 'Invitation CSFMMPH'}
            text={invitation}
            label="Partager l’invitation"
          />
        )}
      />

      <section className="csf-section" data-csf-tour="invite-panel">
        <SectionHead kicker="Lien d’inscription" title="Un lien, un nouveau destin." />
        <div className="csf-grid csf-grid--2">
          <div className="csf-card">
            <div className="csf-card-head">
              <h3 className="csf-card-title">Lien à envoyer</h3>
              <span className="csf-badge csf-badge--gold">Inscription</span>
            </div>
            <p className="csf-card-text">
              Le futur player crée son compte CSFMMPH directement. Aucun compte ChifPam n’est nécessaire.
            </p>
            <input className="csf-input" readOnly value={inviteUrl} aria-label="Lien d’invitation" />
            <div className="csf-row" style={{ marginTop: 12 }}>
              <ShareLinks url={inviteUrl} title="Invitation CSFMMPH" text={invitation} label="Envoyer" />
              <Link href="/csfmmph/register" className="csf-btn csf-btn--ghost csf-btn--sm">Voir l’inscription</Link>
            </div>
          </div>

          <div className="csf-card">
            <div className="csf-card-head">
              <h3 className="csf-card-title">Message prêt à envoyer</h3>
            </div>
            <p className="csf-card-text">
              « {invitation} Crée ton profil permanent, participe aux championnats et construis ton palmarès :
              {' '}<span className="csf-gold">{inviteUrl}</span> »
            </p>
            <p className="csf-hint">
              Le lien ouvre directement le formulaire d’inscription. Le pseudonyme choisi deviendra
              l’identité sportive permanente du player.
            </p>
          </div>
        </div>
      </section>

      <section className="csf-section">
        <SectionHead kicker="Partager un championnat" title="Le lien dépend de la page." />
        <div className="csf-grid csf-grid--2">
          <div className="csf-card">
            <h3 className="csf-card-title">Championnat</h3>
            <p className="csf-card-text">
              Ouvrez la page d’un championnat ou d’une saison, puis utilisez « Partager ».
              Le lien mène directement à la compétition, au calendrier ou à l’archive.
            </p>
            <Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost csf-btn--sm">Choisir un championnat</Link>
          </div>
          <div className="csf-card">
            <h3 className="csf-card-title">Player</h3>
            <p className="csf-card-text">
              Chaque profil public possède son propre lien de partage : palmarès, statistiques et chronologie.
            </p>
            <Link href="/csfmmph/players" className="csf-btn csf-btn--ghost csf-btn--sm">Voir les players</Link>
          </div>
        </div>
      </section>
    </>
  );
}
