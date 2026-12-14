'use client';

import { useEffect } from 'react';
import { decodeFrame } from '@/lib/csfmmph/motion';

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
const DECODE_DURATION = 420;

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

/**
 * Le libellé se résout sur place. On ne touche qu'au nœud texte existant :
 * remplacer `textContent` casserait les références DOM détenues par React.
 */
function animateDecode(element: HTMLElement) {
  const node = numberNode(element);
  if (!node || element.dataset.decoded === 'true') return;
  const finalText = node.nodeValue ?? '';
  if (!finalText.trim()) return;

  element.dataset.decoded = 'true';
  const start = performance.now();
  element.classList.add('is-decoding');

  const tick = (now: number) => {
    const progress = Math.min(1, (now - start) / DECODE_DURATION);
    node.nodeValue = decodeFrame(finalText, progress);
    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      node.nodeValue = finalText;
      element.classList.remove('is-decoding');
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

    // Toucher un nœud avant que React l'ait hydraté produit un écart entre le
    // HTML servi et les props du client : React signale l'erreur et régénère
    // l'arbre, ce qui efface les classes de révélation. On attend donc la fibre.
    // Passé le délai de grâce, on agit quand même : mieux vaut un contenu
    // visible qu'un contenu qui ne s'affiche jamais.
    let disposed = false;
    const isHydrated = (element: Element) =>
      Object.getOwnPropertyNames(element).some((key) => key.startsWith('__reactFiber$'));

    const whenHydrated = (element: Element, run: () => void, attempt = 0) => {
      if (disposed) return;
      if (isHydrated(element) || attempt > 60) {
        run();
        return;
      }
      window.setTimeout(() => whenHydrated(element, run, attempt + 1), 60);
    };


    const revealObserver = hasObserver
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              const target = entry.target;
              revealObserver?.unobserve(target);
              whenHydrated(target, () => target.classList.add('is-inview'));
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
              const target = entry.target as HTMLElement;
              countObserver?.unobserve(target);
              whenHydrated(target, () => animateCounter(target));
            });
          },
          { threshold: 0.35 },
        )
      : null;

    const decodeObserver = hasObserver
      ? new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              const target = entry.target as HTMLElement;
              decodeObserver?.unobserve(target);
              whenHydrated(target, () => animateDecode(target));
            });
          },
          { threshold: 0.6 },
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

    // L'état de révélation vit dans le DOM : si React régénère un sous-arbre,
    // le nouveau nœud est simplement ré-observé.
    const observeReveal = (element: Element) => {
      if (element.classList.contains('is-inview')) return;
      if (revealObserver) revealObserver.observe(element);
      else element.classList.add('is-inview');
    };

    const observeCount = (element: HTMLElement) => {
      if (element.dataset.counted === 'true') return;
      if (countObserver) countObserver.observe(element);
      else whenHydrated(element, () => animateCounter(element));
    };

    const observeDecode = (element: HTMLElement) => {
      if (element.dataset.decoded === 'true') return;
      if (decodeObserver) decodeObserver.observe(element);
      else whenHydrated(element, () => animateDecode(element));
    };

    const scanStaggerGroup = (group: Element) => {
      Array.from(group.children).forEach((child) => {
        if (child instanceof Element) observeReveal(child);
      });
    };

    const scanScope = (scope: ParentNode) => {
      scope.querySelectorAll(REVEAL_TARGETS).forEach(observeReveal);
      scope.querySelectorAll(STAGGER_GROUPS).forEach(scanStaggerGroup);
      scope.querySelectorAll<HTMLElement>('[data-count]').forEach(observeCount);
      scope.querySelectorAll<HTMLElement>('[data-decode]').forEach(observeDecode);
    };

    // Un nœud ajouté peut être lui-même une cible : on le teste avant son sous-arbre.
    const scanNode = (node: Element) => {
      if (node.matches(REVEAL_TARGETS)) observeReveal(node);
      if (node.matches(STAGGER_GROUPS)) scanStaggerGroup(node);
      if (node.matches('[data-count]')) observeCount(node as HTMLElement);
      if (node.matches('[data-decode]')) observeDecode(node as HTMLElement);
      scanScope(node);
    };

    let pending: Set<Element> | null = null;
    let scanFrame = 0;
    const flush = () => {
      scanFrame = 0;
      const nodes = pending;
      pending = null;
      nodes?.forEach(scanNode);
    };
    const scheduleScan = (node: Element) => {
      if (!pending) pending = new Set();
      pending.add(node);
      if (scanFrame) return;
      scanFrame = requestAnimationFrame(flush);
    };

    // Seuls les sous-arbres ajoutés sont analysés : re-parcourir tout le
    // document à chaque mutation devenait coûteux sur les pages riches.
    const mutation = new MutationObserver((records) => {
      for (const record of records) {
        for (const added of Array.from(record.addedNodes)) {
          if (added.nodeType === 1) scheduleScan(added as Element);
        }
      }
    });

    // Deux frames : laisse React terminer l'hydratation avant de marquer les
    // éléments visibles, sinon les classes ajoutées divergent du HTML serveur.
    let bootFrame = 0;
    const boot = requestAnimationFrame(() => {
      bootFrame = requestAnimationFrame(() => {
        scanScope(root);
        setupParallax();
        setupSpotlight();
      });
    });
    mutation.observe(root, { childList: true, subtree: true });

    return () => {
      disposed = true;
      mutation.disconnect();
      cancelAnimationFrame(boot);
      cancelAnimationFrame(bootFrame);
      if (scanFrame) cancelAnimationFrame(scanFrame);
      revealObserver?.disconnect();
      countObserver?.disconnect();
      decodeObserver?.disconnect();
      removeParallax();
      removeSpotlight();
    };
  }, []);

  return null;
}
