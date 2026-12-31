'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import type { CompetitionAccent } from '@/lib/csfmmph/identity';

export type CompetitionDeckItem = {
  id: string;
  href: string;
  name: string;
  shortName: string | null;
  description: string | null;
  logo: string | null;
  accent: CompetitionAccent;
  status: string;
  statusLabel: string;
  seasonCount: number;
  participantCount: number;
  /** Action de gestion réservée aux ADM qui administrent la compétition. */
  admin?: { href: string; label: string } | null;
};

const OPEN_DELAY = 420;

export function CompetitionDeck({ items }: { items: CompetitionDeckItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);
  const rootRef = useRef<HTMLDivElement>(null);
  const autoRef = useRef(true);

  const activate = (id: string) => {
    autoRef.current = false;
    setOpenId(id);
  };

  useEffect(() => {
    if (items.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(min-width: 861px)').matches) return;
    if (window.matchMedia('(hover: none)').matches) return;

    let index = Math.max(0, items.findIndex((item) => item.id === openId));
    const timer = window.setInterval(() => {
      if (!autoRef.current) return;
      index = (index + 1) % items.length;
      setOpenId(items[index].id);
    }, OPEN_DELAY + 5200);
    return () => window.clearInterval(timer);
  }, [items, openId]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const panel = root.querySelector<HTMLElement>('.csf-deck__item.is-open .csf-deck__panel');
    if (!panel) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        panel.children,
        { y: 16, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.52, ease: 'power3.out', stagger: 0.055, delay: 0.08, overwrite: true },
      );
    }, root);
    return () => ctx.revert();
  }, [openId]);

  return (
    <div className="csf-deck" ref={rootRef}>
      {items.map((item) => {
        const open = item.id === openId;
        return (
          <article
            key={item.id}
            className={`csf-deck__item${open ? ' is-open' : ''}`}
            data-accent={item.accent}
            data-deck-item={item.id}
          >
            <button
              type="button"
              className="csf-deck__hit"
              aria-expanded={open}
              aria-controls={`deck-panel-${item.id}`}
              aria-label={open ? item.name : `Ouvrir ${item.name}`}
              onClick={() => activate(item.id)}
              onFocus={() => activate(item.id)}
              onPointerEnter={() => activate(item.id)}
            />
            <div className="csf-deck__spine" aria-hidden={open}>
              {item.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="csf-deck__crest" src={item.logo} alt="" width={40} height={40} loading="lazy" decoding="async" />
              ) : (
                <span className="csf-deck__crest csf-deck__crest--ph">
                  {(item.shortName ?? item.name).slice(0, 3).toUpperCase()}
                </span>
              )}
              <span className="csf-deck__name">{item.shortName ?? item.name}</span>
            </div>
            <div className="csf-deck__panel" id={`deck-panel-${item.id}`}>
              <span className="csf-deck__watermark" aria-hidden>{item.shortName ?? item.name}</span>
              <div className="csf-deck__head">
                {item.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.logo} alt="" width={44} height={44} loading="lazy" decoding="async" />
                ) : null}
                <div>
                  <div className="csf-kicker" style={{ color: 'var(--csf-accent-2)' }}>{item.statusLabel}</div>
                  <h3 className="csf-deck__title">{item.name}</h3>
                </div>
              </div>
              <p className="csf-deck__desc">
                {item.description || 'Championnat officiel permanent de la communauté CSFMMPH.'}
              </p>
              <div className="csf-deck__facts">
                <span className="csf-deck__fact"><b>{item.seasonCount}</b> saison(s)</span>
                <span className="csf-deck__fact"><b>{item.participantCount}</b> players</span>
              </div>
              {/* Pas de préchargement : chaque championnat est un rendu lourd (une
                  vingtaine de requêtes). Sept cartes préchargées saturaient
                  l'authentification Supabase et faisaient expirer la fonction. */}
              <Link href={item.href} prefetch={false} className="csf-deck__cta">
                Entrer dans la compétition <span aria-hidden>→</span>
              </Link>
              {item.admin ? (
                <Link href={item.admin.href} prefetch={false} className="csf-deck__admin">
                  {item.admin.label} <span aria-hidden>→</span>
                </Link>
              ) : null}
              <span className="csf-deck__bar" aria-hidden />
            </div>
          </article>
        );
      })}
    </div>
  );
}
