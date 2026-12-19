'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Award,
  BellRing,
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  Network,
  Newspaper,
  Medal,
  ScrollText,
  Sparkles,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';

type AdminNavProps = {
  isPrincipal: boolean;
  isCouncil: boolean;
  hasChampionship: boolean;
};

type Item = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  principal?: boolean;
  staff?: boolean;
};

const ITEMS: Item[] = [
  { href: '/csfmmph/admin', label: 'Vue d’ensemble', icon: LayoutDashboard, exact: true },
  { href: '/csfmmph/admin/season', label: 'Saison', icon: CalendarDays, principal: true },
  { href: '/csfmmph/admin/specials', label: 'Spéciales', icon: Trophy, principal: true },
  { href: '/csfmmph/admin/applications', label: 'Candidatures', icon: ClipboardList },
  { href: '/csfmmph/admin/results', label: 'Résultats', icon: Activity },
  { href: '/csfmmph/admin/championships', label: 'Championnats', icon: Trophy },
  { href: '/csfmmph/admin/players', label: 'Players', icon: Users },
  { href: '/csfmmph/admin/admins', label: 'Admins', icon: Users, principal: true },
  { href: '/csfmmph/admin/hierarchy', label: 'Hiérarchie', icon: Network, staff: true },
  { href: '/csfmmph/admin/announcements', label: 'Actualités', icon: Newspaper, staff: true },
  { href: '/csfmmph/admin/palmares', label: 'Palmarès', icon: Medal, principal: true },
  { href: '/csfmmph/admin/push', label: 'Notifications', icon: BellRing, principal: true },
  { href: '/csfmmph/admin/hall-of-fame', label: 'Hall of Fame', icon: Sparkles, principal: true },
  { href: '/csfmmph/admin/ballon-dor', label: 'Ballon d’Or', icon: Award, principal: true },
  { href: '/csfmmph/admin/audit', label: 'Audit', icon: ScrollText, principal: true },
];

function isActive(pathname: string, item: Item) {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AdminNav({ isPrincipal, isCouncil, hasChampionship }: AdminNavProps) {
  const pathname = usePathname();
  const visible = ITEMS.filter((item) => {
    if (item.principal) return isPrincipal;
    if (item.staff) return isPrincipal || isCouncil;
    if (item.href === '/csfmmph/admin/championships' || item.href === '/csfmmph/admin/results') {
      return isPrincipal || isCouncil || hasChampionship;
    }
    return true;
  });

  return (
    <nav className="csf-admin-nav" aria-label="Navigation administration" data-csf-tour="admin-nav">
      <div className="csf-admin-nav__inner">
        {visible.map((item) => {
          const active = isActive(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`csf-admin-nav__link${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <item.icon size={16} strokeWidth={1.9} aria-hidden />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
