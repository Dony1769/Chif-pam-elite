import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';
import { LogoutButton } from '@/components/csfmmph/LogoutButton';
import { getCsfSession } from '@/server/csfmmph/session';
import { fontVars } from '../fc-career/manager/_ui/fonts';
import './csfmmph.css';

export const metadata: Metadata = {
  title: { default: 'CSFMMPH — Communauté Sakalakawèl de FC Mobile', template: '%s · CSFMMPH' },
  description:
    'CSFMMPH : championnats, résultats, classements, trophées et mémoire sportive de la communauté FC Mobile haïtienne.',
  robots: { index: false, follow: false, nocache: true },
};

export const dynamic = 'force-dynamic';

const LINKS = [
  { href: '/csfmmph/championships', label: 'Championnats' },
  { href: '/csfmmph/players', label: 'Players' },
  { href: '/csfmmph/rankings', label: 'Classements' },
  { href: '/csfmmph/trophies', label: 'Palmarès' },
  { href: '/csfmmph/hall-of-fame', label: 'Hall of Fame' },
  { href: '/csfmmph/records', label: 'Records' },
  { href: '/csfmmph/news', label: 'Actualités' },
];

export default async function CsfLayout({ children }: { children: React.ReactNode }) {
  const session = await getCsfSession();

  return (
    <div className={`csf ${fontVars}`}>
      <header className="csf-topbar">
        <Link href="/csfmmph" className="csf-brand" aria-label="CSFMMPH, accueil">
          <CsfEmblem size={34} />
          <span>CSF<b>MMPH</b></span>
        </Link>

        <nav className="csf-nav" aria-label="Navigation CSFMMPH">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href}>{link.label}</Link>
          ))}
          {session ? <Link href="/csfmmph/dashboard">Mon espace</Link> : null}
        </nav>

        <details className="csf-menu">
          <summary aria-label="Ouvrir le menu">Menu</summary>
          <div className="csf-menu-panel">
            {LINKS.map((link) => (
              <Link key={link.href} href={link.href}>{link.label}</Link>
            ))}
            {session ? (
              <>
                <Link href="/csfmmph/dashboard">Mon espace</Link>
                <Link href="/csfmmph/profile">Mon profil</Link>
                {(session.isStaff || session.championshipIds.length > 0) ? (
                  <Link href="/csfmmph/admin">Administration</Link>
                ) : null}
                <LogoutButton className="csf-btn csf-btn--ghost csf-btn--sm" />
              </>
            ) : (
              <>
                <Link href="/csfmmph/login">Se connecter</Link>
                <Link href="/csfmmph/register">Créer un compte</Link>
              </>
            )}
          </div>
        </details>

        <div className="csf-account">
          {session ? (
            <>
              <Link href="/csfmmph/dashboard" className="csf-account-name">{session.member.nickname}</Link>
              {(session.isStaff || session.championshipIds.length > 0) ? (
                <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost csf-btn--sm">Admin</Link>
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
      </header>

      <main className="csf-main">{children}</main>

      <footer className="csf-footer">
        <span>© {new Date().getFullYear()} CSFMMPH — Every player has a story. Every championship makes history.</span>
        <nav aria-label="Informations">
          <Link href="/csfmmph/championships">Compétitions</Link>
          <Link href="/csfmmph/players">Communauté</Link>
          <Link href="/csfmmph/news">Actualités</Link>
          <Link href="/">ChifPam</Link>
        </nav>
      </footer>
    </div>
  );
}
