'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChevronRight,
  CircleHelp,
  Coins,
  Command,
  Compass,
  Crown,
  Gamepad2,
  Gift,
  History,
  Home,
  LayoutGrid,
  LogOut,
  Medal,
  Menu,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { MonetagRuntime } from '@/components/chifpam/ads/MonetagRuntime';
import { LiquidBackdrop } from '@/components/chifpam/visual/LiquidBackdrop';
import { LivingEdges } from '@/components/chifpam/visual/LivingEdges';
import { signOutAndClearClientSession } from '@/lib/client-session';
import { cn } from '@/lib/cn';
import { GAME_CATALOG } from '@/lib/chifpam/catalog';

type ShellProfile = {
  id: string;
  username: string | null;
  avatar_url: string | null;
  jetons_cp: number | null;
  balance: number | null;
  level: number | null;
  xp: number | null;
  role: string | null;
  is_banned: boolean | null;
};

const MAIN_NAV = [
  { href: '/client/home', label: 'Accueil', icon: Home },
  { href: '/client/arcade', label: 'Arcade', icon: LayoutGrid },
  { href: '/client/arena', label: 'Arène', icon: Swords, hint: 'Live' },
  { href: '/client/leaderboard', label: 'Classements', icon: Trophy },
  { href: '/client/sponsors', label: 'Sponsors', icon: Sparkles, hint: 'CP' },
  { href: '/client/social', label: 'Communauté', icon: Users },
  { href: '/client/friends', label: 'Amis', icon: Users },
] as const;

const UNIVERSE_NAV = [
  { href: '/client/market', label: 'Marché & boutique', icon: ShoppingBag },
  { href: '/client/finance', label: 'Portefeuille', icon: Wallet },
  { href: '/client/rewards', label: 'Récompenses', icon: Gift },
  { href: '/client/challenges', label: 'Défis', icon: Shield },
  { href: '/client/history', label: 'Historique', icon: History },
  { href: '/client/vip', label: 'VIP', icon: Crown },
  { href: '/client/profile', label: 'Profil', icon: User },
  { href: '/client/help', label: 'Aide', icon: CircleHelp },
] as const;

const MOBILE_NAV = [
  { href: '/client/home', label: 'Accueil', icon: Home },
  { href: '/client/arcade', label: 'Arcade', icon: LayoutGrid },
  { href: '/client/arena', label: 'Arène', icon: Swords },
  { href: '/client/leaderboard', label: 'Rangs', icon: Trophy },
  { href: '/client/profile', label: 'Profil', icon: User },
] as const;

const PAGE_TITLES: Array<[string, string]> = [
  ['/client/home', 'Tableau de bord'],
  ['/client/arcade', 'Arcade'],
  ['/client/arena', 'Arène multijoueur'],
  ['/client/leaderboard', 'Classements'],
  ['/client/sponsors', 'Centre sponsors'],
  ['/client/social', 'Communauté'],
  ['/client/friends', 'Amis'],
  ['/client/market', 'Marché'],
  ['/client/finance', 'Portefeuille'],
  ['/client/rewards', 'Récompenses'],
  ['/client/challenges', 'Défis'],
  ['/client/history', 'Historique'],
  ['/client/notifications', 'Notifications'],
  ['/client/quiz', 'Quiz Insights'],
  ['/client/play', 'Jeu'],
  ['/client/chat', 'Chat'],
  ['/client/rank', 'Classement'],
  ['/client/vip', 'VIP'],
  ['/client/profile', 'Profil'],
  ['/client/help', 'Aide'],
];

function pageTitle(pathname: string) {
  const hit = PAGE_TITLES.find(([href]) => pathname === href || pathname.startsWith(`${href}/`));
  if (hit) return hit[1];
  if (pathname.startsWith('/client/')) return 'ChifPam';
  return 'ChifPam';
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initials(name?: string | null) {
  return (name || 'CP').slice(0, 2).toUpperCase();
}

function Brand() {
  return (
    <Link href="/client/home" className="cpn-brand" aria-label="ChifPam, accueil">
      <span className="cpn-brand__mark">
        <Sparkles size={19} />
      </span>
      <span>
        <span className="cpn-brand__name">
          CHIF<b>PAM</b>
        </span>
        <span className="cpn-brand__sub">Play · Compete · Earn</span>
      </span>
    </Link>
  );
}

function NavLink({
  href,
  label,
  icon: Icon,
  hint,
  pathname,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: typeof Home;
  hint?: string;
  pathname: string;
  onNavigate?: () => void;
}) {
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={cn('cpn-nav__item', active && 'is-active')}
      aria-current={active ? 'page' : undefined}
    >
      <span className="cpn-nav__icon">
        <Icon size={16} />
      </span>
      <span>{label}</span>
      {hint ? <span className="cpn-nav__hint">{hint}</span> : null}
      {active ? <ChevronRight size={13} className="ml-auto opacity-60" /> : null}
    </Link>
  );
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const links = useMemo(() => {
    const pages = [...MAIN_NAV, ...UNIVERSE_NAV].map((item) => ({
      href: item.href,
      label: item.label,
      group: 'Pages',
      icon: item.icon,
    }));
    const games = GAME_CATALOG.map((game) => ({
      href: game.href,
      label: game.name,
      group: 'Jeux',
      icon: Gamepad2,
    }));
    const all = [...pages, ...games];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all.filter((item) => `${item.label} ${item.group}`.toLowerCase().includes(q)).slice(0, 14);
  }, [query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-sm" onClick={onClose} role="presentation">
      <div
        className="cpn-glass w-full max-w-xl overflow-hidden rounded-3xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Recherche rapide"
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <Search size={17} className="text-white/45" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un jeu, une page…"
            className="h-8 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/35"
          />
          <button type="button" onClick={onClose} className="cpn-iconbtn h-8 w-8" aria-label="Fermer">
            <X size={15} />
          </button>
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-2">
          {links.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-white/45">Aucun résultat.</p>
          ) : (
            links.map((item) => (
              <Link
                key={`${item.group}-${item.href}`}
                href={item.href}
                onClick={onClose}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/75 transition hover:bg-white/6 hover:text-white"
              >
                <span className="grid size-8 place-items-center rounded-lg bg-white/5 text-white/55">
                  <item.icon size={15} />
                </span>
                <span className="flex-1">{item.label}</span>
                <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/30">{item.group}</span>
              </Link>
            ))
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-white/10 px-4 py-2.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/30">
          <Command size={11} /> K pour ouvrir · Esc pour fermer
        </div>
      </div>
    </div>
  );
}

export function ChifPamShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<ShellProfile | null>(null);
  const [unread, setUnread] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [rewardBudget, setRewardBudget] = useState<number | null>(null);

  const loadProfile = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from('profiles')
      .select('id, username, avatar_url, jetons_cp, balance, level, xp, role, is_banned')
      .eq('id', user.id)
      .maybeSingle();
    if (data) setProfile(data as ShellProfile);

    const { data: budgetData } = await supabase.rpc('cp_budget_public');
    setRewardBudget(Number((budgetData as { remaining_cp?: number } | null)?.remaining_cp ?? 0));

    const { count } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
    setUnread(count ?? 0);
  }, []);

  useEffect(() => {
    void loadProfile();
    const timer = window.setInterval(() => void loadProfile(), 60_000);
    return () => window.clearInterval(timer);
  }, [loadProfile, pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  const logout = async () => {
    await signOutAndClearClientSession();
    router.replace('/connexion');
  };

  const title = pageTitle(pathname);
  const isAdmin = profile?.role === 'admin';
  const immersive = [
    '/client/crash',
    '/client/plinko',
    '/client/mines',
    '/client/quiz',
    '/client/biometric-hack',
    '/client/laser-vault',
    '/client/squidglass',
    '/client/hell-elevator',
    '/client/uno',
  ].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const practice = ['/client/quiz', '/client/biometric-hack', '/client/laser-vault']
    .some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

  if (immersive) {
    return (
      <div className="cpn cpn-immersive">
        <MonetagRuntime />
        <LivingEdges />
        <div className="cpn-ambient" aria-hidden="true" />
        {practice ? (
          <div className="cpn-practice-banner" role="status">
            {rewardBudget === 0
              ? 'Cagnotte de gains CP à réapprovisionner · les jeux remboursent la mise, sans profit versé'
              : 'Gains CP validés côté serveur · Crash, Plinko, Mines, Quiz et l’Arène · Biometric & Laser : entraînement'}
          </div>
        ) : null}
        {children}
      </div>
    );
  }

  return (
    <div className="cpn">
      <MonetagRuntime />
      <LiquidBackdrop />
      <LivingEdges />

      <div className="cpn-shell">
        <aside className="cpn-sidebar">
          <Brand />

          <nav className="cpn-nav" aria-label="Navigation principale">
            <span className="cpn-nav__label">Jouer</span>
            {MAIN_NAV.map((item) => (
              <NavLink key={item.href} {...item} pathname={pathname} />
            ))}
            <span className="cpn-nav__label">Mon espace</span>
            {UNIVERSE_NAV.map((item) => (
              <NavLink key={item.href} {...item} pathname={pathname} />
            ))}
          </nav>

          <div className="cpn-sidebar__foot">
            {isAdmin ? (
              <Link href="/admin-chif-pam/dashboard" className="cpn-nav__item">
                <span className="cpn-nav__icon"><Shield size={16} /></span>
                <span>Administration</span>
              </Link>
            ) : null}
            <div className="cpn-card p-3">
              <div className="flex items-center gap-3">
                <span className="cpn-avatar">
                  {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials(profile?.username)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{profile?.username || 'Membre ChifPam'}</p>
                  <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35">
                    Niveau {profile?.level ?? 1}
                  </p>
                </div>
                <button type="button" onClick={logout} className="cpn-iconbtn h-8 w-8" aria-label="Se déconnecter">
                  <LogOut size={14} />
                </button>
              </div>
            </div>
          </div>
        </aside>

        <div className="cpn-main">
          <header className="cpn-topbar">
            <div className="cpn-topbar__title">
              <p>ChifPam Next</p>
              <h1>{title}</h1>
            </div>
            <div className="cpn-topbar__spacer" />

            <button type="button" onClick={() => setPaletteOpen(true)} className="cpn-iconbtn" aria-label="Rechercher">
              <Search size={16} />
            </button>

            <Link href="/client/finance" className="cpn-chip cpn-chip--accent" title="Jetons CP">
              <Coins size={14} />
              <span className="tabular-nums">{(profile?.jetons_cp ?? 0).toLocaleString('fr-FR')}</span>
              <span className="text-[9px] opacity-60">CP</span>
            </Link>

            <Link href="/client/finance" className="cpn-chip cpn-chip--htg hidden sm:inline-flex" title="Solde HTG">
              <Wallet size={14} />
              <span className="tabular-nums">{(profile?.balance ?? 0).toLocaleString('fr-FR')}</span>
              <span className="text-[9px] opacity-60">HTG</span>
            </Link>

            <Link href="/client/notifications" className="cpn-iconbtn relative" aria-label="Notifications">
              <Bell size={16} />
              {unread > 0 ? <span className="cpn-badge-count">{unread > 9 ? '9+' : unread}</span> : null}
            </Link>

            <Link href="/client/profile" className="cpn-avatar" aria-label="Mon profil">
              {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : initials(profile?.username)}
            </Link>
          </header>

          <main className="cpn-page">{children}</main>
        </div>
      </div>

      <nav className="cpn-mobilebar" aria-label="Navigation mobile">
        <div className="cpn-mobilebar__inner">
          {MOBILE_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn('cpn-mobilebar__item', isActive(pathname, item.href) && 'is-active')}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </Link>
          ))}
          <button type="button" onClick={() => setMoreOpen(true)} className="cpn-mobilebar__item" aria-label="Plus de pages">
            <Menu size={18} />
            <span>Plus</span>
          </button>
        </div>
      </nav>

      {moreOpen ? (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm" onClick={() => setMoreOpen(false)} role="presentation">
          <div
            className="cpn-more-sheet absolute inset-x-0 bottom-0 rounded-t-[28px] border-t border-white/10 bg-[#0b0f18]/95 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Toutes les pages"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
            <div className="mb-3 flex items-center justify-between">
              <p className="cpn-kicker cpn-kicker--accent">Toutes les pages</p>
              <button type="button" onClick={() => setMoreOpen(false)} className="cpn-iconbtn h-8 w-8" aria-label="Fermer">
                <X size={15} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[...MAIN_NAV, ...UNIVERSE_NAV].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl border border-white/8 bg-white/4 px-3 py-3 text-xs font-semibold text-white/75"
                >
                  <item.icon size={16} className="text-white/45" />
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl border border-white/8 bg-white/3 px-3 py-3">
              <span className="flex items-center gap-2 text-xs font-semibold text-white/60">
                <Medal size={15} /> {profile?.username || 'Membre'}
              </span>
              <button type="button" onClick={logout} className="cpn-btn cpn-btn--sm">
                <LogOut size={13} /> Déconnexion
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
