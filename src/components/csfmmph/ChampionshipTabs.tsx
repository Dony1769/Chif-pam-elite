'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function ChampionshipTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/csfmmph/championships/${slug}`;
  const tabs = [
    { href: base, label: 'Vue d’ensemble' },
    { href: `${base}/history`, label: 'Histoire & archives' },
  ];

  return (
    <nav className="csf-tabs" aria-label="Sections du championnat" data-reveal="fade">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`csf-tab${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
