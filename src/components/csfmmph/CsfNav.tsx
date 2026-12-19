'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronRight,
  ClipboardList,
  HelpCircle,
  Home,
  LogIn,
  Medal,
  Menu,
  Newspaper,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { LogoutButton } from './LogoutButton';

export type CsfNavSession = {
  nickname: string;
  isStaff: boolean;
  hasChampionship: boolean;
  pendingApplications?: number;
} | null;

type NavItem = {
  href: string;
  label: string;
  description?: string;
  icon: LucideIcon;
};

const PRIMARY: NavItem[] = [
  { href: '/csfmmph/championships', label: 'Championnats', icon: Trophy },
  { href: '/csfmmph/competitions', label: 'Inscriptions', icon: ClipboardList },
  { href: '/csfmmph/players', label: 'Players', icon: Users },
  { href: '/csfmmph/trophies', label: 'Palmarès', icon: Medal },
  { href: '/csfmmph/hall-of-fame', label: 'Hall of Fame', icon: Sparkles },
  { href: '/csfmmph/ballon-dor', label: 'Ballon d’Or', icon: Award },
  { href: '/csfmmph/records', label: 'Records', icon: BookOpen },
  { href: '/csfmmph/news', label: 'Actualités', icon: Newspaper },
];

const MOBILE: NavItem[] = [
  { href: '/csfmmph', label: 'Accueil', icon: Home },
  { href: '/csfmmph/championships', label: 'Ligues', icon: Trophy },
  { href: '/csfmmph/competitions', label: 'Inscrire', icon: ClipboardList },
  { href: '/csfmmph/players', label: 'Players', icon: Users },
];

const SECONDARY: NavItem[] = [
  { href: '/csfmmph/trophies', label: 'Palmarès', description: 'Les trophées de la communauté', icon: Medal },
  { href: '/csfmmph/hall-of-fame', label: 'Hall of Fame', description: 'Les légendes intronisées', icon: Sparkles },
  { href: '/csfmmph/ballon-dor', label: 'Ballon d’Or', description: 'Dix nommés, un lauréat', icon: Award },
  { href: '/csfmmph/records', label: 'Livre des records', description: 'Les limites historiques', icon: BookOpen },
  { href: '/csfmmph/news', label: 'Actualités', description: 'Les communiqués officiels', icon: Newspaper },
  { href: '/csfmmph/inviter', label: 'Inviter un player', description: 'Partager un lien d’inscription', icon: UserPlus },
];

function isActive(pathname: string, href: string) {
  if (href === '/csfmmph') return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function CsfDesktopNav({ session }: { session: CsfNavSession }) {
  const pathname = usePathname();

  return (
    <nav className="csf-nav" aria-label="Navigation principale">
      {PRIMARY.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(pathname, item.href) ? 'page' : undefined}
        >
          {item.label}
        </Link>
      ))}
      {session ? (
        <Link
          href="/csfmmph/dashboard"
          aria-current={isActive(pathname, '/csfmmph/dashboard') ? 'page' : undefined}
        >
          Mon espace
        </Link>
      ) : null}
      <button
        type="button"
        className="csf-nav__help"
        title="Revoir le guide de cette page"
        onClick={() => window.dispatchEvent(new Event('csf-guide-open'))}
      >
        Aide
      </button>
    </nav>
  );
}

export function CsfMobileNav({ session }: { session: CsfNavSession }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (wasOpen.current && !open) triggerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const accountLinks: NavItem[] = session
    ? [
        { href: '/csfmmph/dashboard', label: 'Mon espace', description: 'Votre tableau de bord', icon: UserRound },
        { href: '/csfmmph/profile#guide', label: 'Paramètres', description: 'Profil et guide de prise en main', icon: Sparkles },
        ...(session.isStaff || session.hasChampionship
          ? [{
              href: '/csfmmph/admin',
              label: 'Administration',
              description: session.pendingApplications
                ? `${session.pendingApplications} candidature${session.pendingApplications > 1 ? 's' : ''} à traiter`
                : 'Gérer les compétitions',
              icon: ShieldCheck,
            }]
          : []),
      ]
    : [
        { href: '/csfmmph/login', label: 'Se connecter', description: 'Retrouver votre espace', icon: LogIn },
        { href: '/csfmmph/register', label: 'Créer un compte', description: 'Commencer votre histoire', icon: UserRound },
      ];

  return (
    <>
      <nav className="csf-mobile-nav" aria-label="Navigation mobile">
        {MOBILE.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`csf-mobile-nav__item${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <item.icon size={20} strokeWidth={1.8} aria-hidden />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          ref={triggerRef}
          type="button"
          className={`csf-mobile-nav__item${open ? ' is-active' : ''}`}
          aria-expanded={open}
          aria-controls="csf-more-sheet"
          onClick={() => setOpen(true)}
        >
          <Menu size={20} strokeWidth={1.8} aria-hidden />
          <span>Plus</span>
        </button>
      </nav>

      {open ? (
        <div className="csf-sheet-layer">
          <button
            type="button"
            className="csf-sheet-backdrop"
            aria-label="Fermer le menu"
            onClick={() => setOpen(false)}
          />
          <div
            id="csf-more-sheet"
            className="csf-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="csf-sheet-title"
          >
            <span className="csf-sheet__handle" aria-hidden />
            <div className="csf-sheet__head">
              <div>
                <div className="csf-kicker">Explorer</div>
                <h2 id="csf-sheet-title" className="csf-h3">La CSFMMPH</h2>
              </div>
              <button
                ref={closeRef}
                type="button"
                className="csf-icon-btn"
                aria-label="Fermer"
                onClick={() => setOpen(false)}
              >
                <X size={18} aria-hidden />
              </button>
            </div>

            <div className="csf-sheet__grid">
              {SECONDARY.map((item) => (
                <Link key={item.href} href={item.href} className="csf-sheet__link" onClick={close}>
                  <item.icon size={19} strokeWidth={1.8} aria-hidden />
                  <span>
                    <b>{item.label}</b>
                    {item.description ? <small>{item.description}</small> : null}
                  </span>
                  <ChevronRight size={16} aria-hidden />
                </Link>
              ))}
            </div>

            <div className="csf-sheet__account">
              <div className="csf-sheet__account-head">
                <span className="csf-kicker">{session ? 'Votre espace' : 'Rejoindre la communauté'}</span>
                {session ? <span className="csf-sheet__nickname">{session.nickname}</span> : null}
              </div>
              <div className="csf-sheet__grid csf-sheet__grid--compact">
                {accountLinks.map((item) => (
                  <Link key={item.href} href={item.href} className="csf-sheet__link" onClick={close}>
                    <item.icon size={19} strokeWidth={1.8} aria-hidden />
                    <span>
                      <b>{item.label}</b>
                      {item.description ? <small>{item.description}</small> : null}
                    </span>
                    <ChevronRight size={16} aria-hidden />
                  </Link>
                ))}
              </div>
              <button
                type="button"
                className="csf-sheet__link"
                onClick={() => {
                  close();
                  window.dispatchEvent(new Event('csf-guide-open'));
                }}
              >
                <HelpCircle size={19} strokeWidth={1.8} aria-hidden />
                <span>
                  <b>Aide de cette page</b>
                  <small>Revoir le guide pas à pas</small>
                </span>
                <ChevronRight size={16} aria-hidden />
              </button>
              {session ? (
                <LogoutButton className="csf-btn csf-btn--ghost csf-btn--sm csf-sheet__logout" onDone={close} />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
