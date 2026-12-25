import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE_URL } from '@/lib/site';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';
import { CsfToaster } from '@/components/csfmmph/ActionForm';
import { CsfGuide } from '@/components/csfmmph/Guide';
import { ApplicationAlerts } from '@/components/csfmmph/admin/ApplicationAlerts';
import { BallonDorSpotlight } from '@/components/csfmmph/ballon-dor/BallonDorSpotlight';
import { EditionAwardsSpotlight } from '@/components/csfmmph/EditionAwardsSpotlight';
import { CsfDesktopNav, CsfMobileNav, type CsfNavSession } from '@/components/csfmmph/CsfNav';
import { LogoutButton } from '@/components/csfmmph/LogoutButton';
import { CsfScrollProgress } from '@/components/csfmmph/ScrollProgress';
import { CsfSoundRuntime } from '@/components/csfmmph/SoundRuntime';
import { CsfSoundToggle } from '@/components/csfmmph/SoundToggle';
import { JsonLd } from '@/components/csfmmph/JsonLd';
import { csfGraph, csfOrganizationNode, csfWebSiteNode } from '@/lib/csfmmph/structured-data';
import { countPendingApplications } from '@/server/csfmmph/data';
import { loadBallonDorSpotlight } from '@/server/csfmmph/ballon-dor';
import { loadEditionAwardsSpotlight } from '@/server/csfmmph/edition-awards';
import { getCsfSession } from '@/server/csfmmph/session';
import { fontVars } from '../fc-career/manager/_ui/fonts';
import './csfmmph.css';
import './motion.css';
// Le terrain du onze et le dialogue de partage sont partagés par plusieurs
// routes CSFMMPH (championnat, onze de la saison, Ballon d'Or) : la feuille vit
// au niveau du layout pour qu'aucune page n'hérite d'un bloc sans mise en forme.
import './championships/[slug]/championship.css';

const CSF_DESCRIPTION =
  'CSFMMPH — Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti : championnats permanents, classements vérifiés, trophées, records et archives du football compétitif FC Mobile.';

/** Organisation + site : lus par les moteurs sur chaque page CSFMMPH. */
const CSF_JSON_LD = csfGraph([csfOrganizationNode(), csfWebSiteNode()]);

// Un rendu authentifié enchaîne les allers-retours Supabase : sans marge, une
// réponse lente de l'authentification tuait la fonction à 10 s (page d'incident).
export const maxDuration = 30;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'CSFMMPH — Communauté Sakalakawèl de FC Mobile', template: '%s · CSFMMPH' },
  description: CSF_DESCRIPTION,
  alternates: { canonical: '/csfmmph' },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    siteName: 'CSFMMPH',
    locale: 'fr_HT',
    url: '/csfmmph',
    title: 'CSFMMPH — Every player has a story.',
    description: CSF_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CSFMMPH — Every player has a story.',
    description: CSF_DESCRIPTION,
  },
};

export const dynamic = 'force-dynamic';

export default async function CsfLayout({ children }: { children: React.ReactNode }) {
  const session = await getCsfSession();
  const managesApplications = Boolean(session && (session.isStaff || session.championshipIds.length > 0));
  const pendingApplications = session && managesApplications
    ? await countPendingApplications(session.member.id)
    : 0;
  // Annonce non retirable du Ballon d'Or : la base décide ce que ce membre doit
  // voir (bulletin, vote des ADM, révélation), une seule fois par étape.
  const spotlight = session ? await loadBallonDorSpotlight(session.member.id) : null;
  // Le Ballon d'Or garde la priorité : la cérémonie de saison attend le tour
  // suivant pour ne jamais superposer deux annonces plein écran.
  const editionSpotlight = session && (spotlight === null || spotlight.kind === 'none')
    ? await loadEditionAwardsSpotlight(session.member.id)
    : null;
  const navSession: CsfNavSession = session
    ? {
        nickname: session.member.nickname,
        isStaff: session.isStaff,
        hasChampionship: session.championshipIds.length > 0,
        pendingApplications,
      }
    : null;

  return (
    <CsfToaster>
      <div className={`csf ${fontVars}`}>
        <JsonLd data={CSF_JSON_LD} />
        <CsfScrollProgress />
        <CsfSoundRuntime />
        {managesApplications ? <ApplicationAlerts initialPending={pendingApplications} /> : null}
        {spotlight ? <BallonDorSpotlight state={spotlight} /> : null}
        {editionSpotlight ? <EditionAwardsSpotlight state={editionSpotlight} /> : null}
        <a className="csf-skip" href="#csf-contenu">Aller au contenu</a>
        <div className="csf-top-scrim" aria-hidden />

        <header className="csf-topbar" data-csf-tour="nav">
          <Link href="/csfmmph" className="csf-brand" aria-label="CSFMMPH, accueil">
            <CsfEmblem size={36} />
            <span className="csf-brand__word">CSF<b>MMPH</b></span>
          </Link>

          <CsfDesktopNav session={navSession} />

          <div className="csf-account">
            {session ? (
              <>
                <Link href="/csfmmph/dashboard" className="csf-account-name">{session.member.nickname}</Link>
                <Link href="/csfmmph/profile#guide" className="csf-account-settings">Paramètres</Link>
                {managesApplications ? (
                  <Link
                    href={pendingApplications > 0 ? '/csfmmph/admin/applications?status=open' : '/csfmmph/admin'}
                    className="csf-btn csf-btn--ghost csf-btn--sm csf-admin-entry"
                    aria-label={
                      pendingApplications > 0
                        ? `Administration, ${pendingApplications} candidature${pendingApplications > 1 ? 's' : ''} à traiter`
                        : 'Administration'
                    }
                  >
                    Admin
                    {pendingApplications > 0 ? (
                      <span className="csf-admin-entry__badge">{pendingApplications}</span>
                    ) : null}
                  </Link>
                ) : null}
                <LogoutButton />
              </>
            ) : (
              <>
                <Link href="/csfmmph/login" className="csf-btn csf-btn--ghost csf-btn--sm">Connexion</Link>
                <Link href="/csfmmph/register" className="csf-btn csf-btn--gold csf-btn--sm">Créer un compte</Link>
              </>
            )}
          </div>

          <div className="csf-topbar__mobile">
            {session ? (
              <Link href="/csfmmph/dashboard" className="csf-btn csf-btn--ghost csf-btn--sm">Mon espace</Link>
            ) : (
              <Link href="/csfmmph/login" className="csf-btn csf-btn--gold csf-btn--sm">Entrer</Link>
            )}
          </div>
        </header>

        <main className="csf-main" id="csf-contenu">{children}</main>

        <footer className="csf-footer">
          <div className="csf-footer__brand">
            <CsfEmblem size={48} />
            <div>
              <div className="csf-footer__name">CSF<b>MMPH</b></div>
              <p>Every player has a story. Every championship makes history.</p>
            </div>
          </div>

          <div className="csf-footer__cols">
            <div>
              <span className="csf-footer__label">Plateforme</span>
              <Link href="/csfmmph/championships">Championnats</Link>
              <Link href="/csfmmph/trophies">Palmarès</Link>
            </div>
            <div>
              <span className="csf-footer__label">Communauté</span>
              <Link href="/csfmmph/players">Players</Link>
              <Link href="/csfmmph/hall-of-fame">Hall of Fame</Link>
              <Link href="/csfmmph/records">Livre des records</Link>
              <Link href="/csfmmph/inviter">Inviter un player</Link>
            </div>
            <div>
              <span className="csf-footer__label">Institution</span>
              <Link href="/csfmmph/institution">Qui sommes-nous</Link>
              <Link href="/csfmmph/news">Actualités</Link>
              <Link href={session ? '/csfmmph/dashboard' : '/csfmmph/register'}>{session ? 'Mon espace' : 'Créer un profil'}</Link>
              <Link href="/">Portail ChifPam</Link>
            </div>
          </div>

          <div className="csf-footer__bottom">
            <span>© {new Date().getFullYear()} CSFMMPH — Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti.</span>
            <span className="csf-footer__motto">Fondée pour durer.</span>
          </div>
        </footer>

          <CsfSoundToggle />
          <CsfMobileNav session={navSession} />
          <CsfGuide joinedAt={session?.member.joined_at ?? ''} />
      </div>
    </CsfToaster>
  );
}
