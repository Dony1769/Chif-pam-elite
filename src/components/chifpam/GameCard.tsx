'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import { ArrowRight, Loader2, X } from 'lucide-react';
import type { GameDef } from '@/lib/chifpam/catalog';
import { GameGlyph } from './icons';
import { Pill } from './ui';

export function GameCard({ game, wide = false }: { game: GameDef; wide?: boolean }) {
  const router = useRouter();
  const cardRef = useRef<HTMLAnchorElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [opening, setOpening] = useState(false);
  const [mounted, setMounted] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const launch = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    event.preventDefault();
    if (opening) return;
    setOpening(true);
  };

  useEffect(() => {
    if (!opening) return;
    const card = cardRef.current;
    const overlay = overlayRef.current;
    const panel = panelRef.current;
    if (!card || !overlay || !panel) {
      router.push(game.href);
      return;
    }
    const tl = gsap.timeline();
    tl.to(card, { scale: 1.018, duration: 0.22, ease: 'power2.out' })
      .to(overlay, { opacity: 1, duration: 0.32, ease: 'power2.out' }, 0)
      .fromTo(panel, { y: 36, opacity: 0, scale: 0.97 }, { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: 'power3.out' }, 0.08);
    timer.current = window.setTimeout(() => router.push(game.href), 880);
    return () => {
      tl.kill();
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [game.href, opening, router]);

  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    setOpening(false);
    if (overlayRef.current) gsap.to(overlayRef.current, { opacity: 0, duration: 0.2 });
  };

  return (
    <>
      <Link
        ref={cardRef}
        href={game.href}
        onClick={launch}
        data-accent={game.accent}
        className={`cpn-game ${wide ? 'cpn-game--wide' : ''}`}
        aria-label={`Jouer à ${game.name}`}
      >
        <span className="cpn-game__bg" aria-hidden="true" />
        <span className="cpn-game__lines" aria-hidden="true" />
        <span className="cpn-game__art" aria-hidden="true">
          <GameGlyph name={game.icon} size={44} />
        </span>
        <span className="cpn-game__meta">
          <Pill tone="accent">{game.category}</Pill>
          {game.practice ? <Pill>Entraînement</Pill> : null}
          {game.badge ? <Pill tone="gold">{game.badge}</Pill> : null}
        </span>
        <h3 className="cpn-game__name">{game.name}</h3>
        <p className="cpn-game__tagline">{game.tagline}</p>
        <span className="cpn-game__foot">
          <span className="cpn-game__players">{game.modes.join(' / ')}</span>
          <span className="cpn-game__go">
            Jouer <ArrowRight size={13} />
          </span>
        </span>
      </Link>

      {mounted && opening
        ? createPortal(
            <div
              ref={overlayRef}
              className="fixed inset-0 z-[120] grid place-items-center bg-[#03050a]/80 p-4 opacity-0 backdrop-blur-xl"
              role="dialog"
              aria-modal="true"
              aria-label={`Ouverture de ${game.name}`}
            >
              <div
                ref={panelRef}
                data-accent={game.accent}
                className="relative w-full max-w-lg overflow-hidden rounded-[30px] border border-white/12 bg-[linear-gradient(160deg,rgba(24,30,45,.96),rgba(7,10,16,.98))] p-8 text-center shadow-[0_40px_120px_rgba(0,0,0,.6)]"
              >
                <button type="button" onClick={cancel} className="cpn-iconbtn absolute right-4 top-4" aria-label="Annuler">
                  <X size={15} />
                </button>
                <span className="cpn-game__art cpn-launch-art">
                  <GameGlyph name={game.icon} size={48} />
                </span>
                <p className="cpn-kicker cpn-kicker--accent">Ouverture du salon</p>
                <h2 className="cpn-h2 mt-2">{game.name}</h2>
                <p className="cpn-lead mx-auto mt-3 max-w-sm">{game.description}</p>
                <div className="mt-6 flex items-center justify-center gap-3 text-xs font-semibold text-white/55">
                  <Loader2 size={15} className="animate-spin text-[var(--cpn-accent)]" />
                  Chargement sécurisé…
                </div>
                <div className="cpn-progress mx-auto mt-5 max-w-xs">
                  <div className="cpn-progress__bar" style={{ width: '72%' }} />
                </div>
                <Link href={game.href} className="cpn-btn cpn-btn--primary cpn-btn--block mt-6">
                  Entrer maintenant <ArrowRight size={15} />
                </Link>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
