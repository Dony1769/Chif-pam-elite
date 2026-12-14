'use client';

import { useEffect } from 'react';

const REVEAL_TARGETS = [
  '[data-reveal]',
  '.csf-page-enter > .csf-section',
  '.csf-page-enter > .csf-manifesto',
  '.csf-page-enter > .csf-history-cta',
  '.csf-page-enter > .csf-auth-shell',
].join(',');

const STAGGER_GROUPS = [
  '.csf-grid',
  '.csf-pillar-grid',
  '.csf-steps',
  '.csf-trophy-grid',
  '.csf-timeline',
  '.csf-criteria-grid',
  '.csf-honours',
  '.csf-showcase',
  '.csf-app-grid',
  '.csf-app-kpis',
].join(',');

const EASE_OUT = (value: number) => 1 - Math.pow(1 - value, 4);

function numberNode(element: HTMLElement): Text | null {
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim()) return node as Text;
  }
  return null;
}

function readCounter(element: HTMLElement) {
  const text = (numberNode(element)?.textContent ?? '').trim();
  const match = text.match(/^([^\d-]*)(-?[\d\s.,]*)(.*)$/);
  const prefix = match?.[1] ?? '';
  const suffix = match?.[3] ?? '';
  const rawTarget = element.getAttribute('data-count-to') ?? match?.[2] ?? '0';
  const target = Number(rawTarget.replace(/[^\d.-]/g, ''));
  return { prefix, suffix, target: Number.isFinite(target) ? target : 0 };
}

function animateCounter(element: HTMLElement) {
  const { prefix, suffix, target } = readCounter(element);
  const node = numberNode(element);
  if (!node || target === 0 || element.dataset.counted === 'true') return;

  const decimals = Number.isInteger(target) ? 0 : 1;
  const formatter = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const duration = 1150;
  const start = performance.now();
  element.dataset.counted = 'true';
  element.classList.add('is-counting');

  const tick = (now: number) => {
    const progress = Math.min(1, (now - start) / duration);
    const value = target * EASE_OUT(progress);
    node.nodeValue = `${prefix}${formatter.format(value)}${suffix}`;
    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      element.classList.remove('is-counting');
    }
  };

  requestAnimationFrame(tick);
}

export function CsfMotionRuntime() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.csf');
    if (!root) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const hasObserver = 'IntersectionObserver' in window;
    const revealSeen = new WeakSet<Element>();
    const countSeen = new WeakSet<Element>();

    const revealObserver = hasObserver
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              entry.target.classList.add('is-inview');
              revealObserver?.unobserve(entry.target);
            });
          },
          { rootMargin: '0px 0px -8% 0px', threshold: 0.01 },
        )
      : null;

    const countObserver = hasObserver
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              animateCounter(entry.target as HTMLElement);
              countObserver?.unobserve(entry.target);
            });
          },
          { threshold: 0.35 },
        )
      : null;

    const finePointer = window.matchMedia('(pointer: fine)').matches;
    let parallaxRoot: HTMLElement | null = null;
    let removeParallax = () => {};
    let spotlight: HTMLElement | null = null;
    let removeSpotlight = () => {};

    const setupParallax = () => {
      if (parallaxRoot || !finePointer) return;
      const element = root.querySelector<HTMLElement>('[data-parallax-root]');
      if (!element) return;
      parallaxRoot = element;
      let frame = 0;
      const move = (event: PointerEvent) => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const rect = element.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
          const y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
          element.style.setProperty('--px', x.toFixed(3));
          element.style.setProperty('--py', y.toFixed(3));
        });
      };
      const leave = () => {
        if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
        element.style.setProperty('--px', '0');
        element.style.setProperty('--py', '0');
      };
      element.addEventListener('pointermove', move);
      element.addEventListener('pointerleave', leave);
      removeParallax = () => {
        element.removeEventListener('pointermove', move);
        element.removeEventListener('pointerleave', leave);
        if (frame) cancelAnimationFrame(frame);
      };
    };

    const setupSpotlight = () => {
      if (spotlight || !finePointer) return;
      const element = root.querySelector<HTMLElement>('[data-spotlight]');
      if (!element) return;
      spotlight = element;
      let frame = 0;
      const move = (event: PointerEvent) => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const rect = element.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const x = ((event.clientX - rect.left) / rect.width) * 100;
          const y = ((event.clientY - rect.top) / rect.height) * 100;
          element.style.setProperty('--mx', `${x.toFixed(2)}%`);
          element.style.setProperty('--my', `${y.toFixed(2)}%`);
        });
      };
      const leave = () => {
        if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
        element.style.setProperty('--mx', '50%');
        element.style.setProperty('--my', '0%');
      };
      element.addEventListener('pointermove', move);
      element.addEventListener('pointerleave', leave);
      removeSpotlight = () => {
        element.removeEventListener('pointermove', move);
        element.removeEventListener('pointerleave', leave);
        if (frame) cancelAnimationFrame(frame);
      };
    };

    const observeReveal = (element: Element) => {
      if (revealSeen.has(element)) return;
      revealSeen.add(element);
      if (revealObserver) revealObserver.observe(element);
      else element.classList.add('is-inview');
    };

    const scan = () => {
      root.querySelectorAll(REVEAL_TARGETS).forEach(observeReveal);
      root.querySelectorAll(STAGGER_GROUPS).forEach((group) => {
        Array.from(group.children).forEach((child) => {
          if (child instanceof Element) observeReveal(child);
        });
      });
      root.querySelectorAll<HTMLElement>('[data-count]').forEach((element) => {
        if (countSeen.has(element)) return;
        countSeen.add(element);
        if (countObserver) countObserver.observe(element);
        else animateCounter(element);
      });
      setupParallax();
      setupSpotlight();
    };

    let scanFrame = 0;
    const scheduleScan = () => {
      if (scanFrame) return;
      scanFrame = requestAnimationFrame(() => {
        scanFrame = 0;
        scan();
      });
    };

    const mutation = new MutationObserver((records) => {
      const changed = records.some(
        (record) =>
          Array.from(record.addedNodes).some((node) => node.nodeType === 1) ||
          Array.from(record.removedNodes).some((node) => node.nodeType === 1),
      );
      if (changed) scheduleScan();
    });
    // Deux frames : laisse React terminer l'hydratation avant de marquer les
    // éléments visibles, sinon les classes ajoutées divergent du HTML serveur.
    const boot = requestAnimationFrame(() => requestAnimationFrame(scheduleScan));
    mutation.observe(root, { childList: true, subtree: true });

    return () => {
      mutation.disconnect();
      cancelAnimationFrame(boot);
      if (scanFrame) cancelAnimationFrame(scanFrame);
      revealObserver?.disconnect();
      countObserver?.disconnect();
      removeParallax();
      removeSpotlight();
    };
  }, []);

  return null;
}
