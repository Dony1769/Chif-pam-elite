'use client';

import { useEffect } from 'react';

const SELECTOR = '.cpn-card, .cpn-hero, .cpn-game, .cpn-glass, .cpn-bento__tile';

export function LivingEdges() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    let last: HTMLElement | null = null;

    const paint = (event: PointerEvent) => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const target = (event.target as Element | null)?.closest<HTMLElement>(SELECTOR) ?? null;
        if (last && last !== target) last.classList.remove('is-living');
        last = target;
        if (!target) return;
        const rect = target.getBoundingClientRect();
        target.style.setProperty('--cpn-mx', `${event.clientX - rect.left}px`);
        target.style.setProperty('--cpn-my', `${event.clientY - rect.top}px`);
        target.classList.add('is-living');
      });
    };

    const clear = () => {
      if (last) last.classList.remove('is-living');
      last = null;
    };

    document.addEventListener('pointermove', paint, { passive: true });
    document.addEventListener('pointerleave', clear, { passive: true });
    return () => {
      document.removeEventListener('pointermove', paint);
      document.removeEventListener('pointerleave', clear);
      if (frame) window.cancelAnimationFrame(frame);
      clear();
    };
  }, []);

  return null;
}
