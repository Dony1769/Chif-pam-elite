'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, HelpCircle, Sparkles, X } from 'lucide-react';
import { guideForPath } from '@/lib/csfmmph/guide';

const ENABLED_KEY = 'csf.guide.enabled';
const DISMISSED_KEY = 'csf.guide.dismissed';
const FORCE_KEY = 'csf.guide.force';
const DAY_MS = 24 * 60 * 60 * 1000;

function readFlag(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeFlag(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Le stockage peut être indisponible en navigation privée.
  }
}

export function CsfGuide({ joinedAt }: { joinedAt: string }) {
  const pathname = usePathname();
  const page = useMemo(() => guideForPath(pathname), [pathname]);
  const [openedPath, setOpenedPath] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(false);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number; bottom: number; right: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const step = page.steps[index] ?? page.steps[0];
  const open = openedPath === pathname;

  const close = useCallback(() => {
    setOpenedPath(null);
    setRect(null);
  }, []);

  const openManual = useCallback(() => {
    setAuto(false);
    setIndex(0);
    setOpenedPath(pathname);
  }, [pathname]);

  useEffect(() => {
    const onOpen = () => openManual();
    window.addEventListener('csf-guide-open', onOpen);
    return () => window.removeEventListener('csf-guide-open', onOpen);
  }, [openManual]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 80);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  useEffect(() => {
    if (!page || open) return;
    const enabled = readFlag(ENABLED_KEY) !== '0';
    const dismissed = readFlag(DISMISSED_KEY) === '1';
    const force = readFlag(FORCE_KEY) === '1';
    const joined = new Date(joinedAt).getTime();
    const age = Number.isFinite(joined) ? Date.now() - joined : DAY_MS;
    const isNew = age >= 0 && age < DAY_MS;
    const seenKey = `csf.guide.seen:${pathname}`;
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(seenKey) === '1';
    } catch {
      seen = false;
    }
    const autoPage = pathname === '/csfmmph/dashboard' || pathname === '/csfmmph/admin';
    const shouldAuto = enabled && (force || (!dismissed && isNew && autoPage && !seen));
    if (!shouldAuto) return;
    try {
      window.sessionStorage.setItem(seenKey, '1');
    } catch {
      // Ignorer.
    }
    if (force) writeFlag(FORCE_KEY, null);
    const timer = window.setTimeout(() => {
      setAuto(true);
      setIndex(0);
      setOpenedPath(pathname);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname, page, joinedAt, open]);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      if (!step?.selector) {
        setRect(null);
        return;
      }
      const element = document.querySelector(step.selector);
      if (!element) {
        setRect(null);
        return;
      }
      const box = element.getBoundingClientRect();
      setRect({ top: box.top, left: box.left, width: box.width, height: box.height, bottom: box.bottom, right: box.right });
    };
    update();
    const scrollTimer = window.setTimeout(() => {
      const element = step?.selector ? document.querySelector(step.selector) : null;
      element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      window.setTimeout(update, 380);
    }, 40);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.clearTimeout(scrollTimer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, step]);

  const finish = () => {
    if (auto) writeFlag(DISMISSED_KEY, '1');
    close();
  };

  const disable = () => {
    writeFlag(DISMISSED_KEY, '1');
    writeFlag(FORCE_KEY, null);
    close();
  };

  const next = () => {
    if (index < page.steps.length - 1) setIndex(index + 1);
    else finish();
  };

  const previous = () => {
    if (index > 0) setIndex(index - 1);
  };

  const cardStyle = (() => {
    if (!rect || typeof window === 'undefined') return undefined;
    const width = Math.min(380, window.innerWidth - 32);
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
    const estimated = 260;
    const below = rect.bottom + 18;
    const top = below + estimated < window.innerHeight ? below : Math.max(16, rect.top - estimated - 18);
    return { top, left, width };
  })();

  return (
    <>
      <button
        type="button"
        className="csf-guide-help"
        data-csf-tour="guide-help"
        aria-label={`Aide — ${page.label}`}
        onClick={openManual}
      >
        <HelpCircle size={20} strokeWidth={2} aria-hidden />
        <span>Aide</span>
      </button>

      {open ? (
        <div className="csf-guide" role="presentation">
          <button type="button" className="csf-guide__scrim" aria-label="Fermer le guide" onClick={close} />
          {rect ? (
            <div
              className="csf-guide__spotlight"
              style={{ top: rect.top - 7, left: rect.left - 7, width: rect.width + 14, height: rect.height + 14 }}
              aria-hidden
            />
          ) : null}
          <div
            ref={dialogRef}
            className={`csf-guide__card${rect ? '' : ' is-centered'}`}
            style={cardStyle}
            role="dialog"
            aria-modal="true"
            aria-labelledby="csf-guide-title"
          >
            <div className="csf-guide__head">
              <div>
                <div className="csf-kicker"><Sparkles size={12} aria-hidden /> Guide · {page.label}</div>
                <div className="csf-guide__count">Étape {index + 1} sur {page.steps.length}</div>
              </div>
              <button ref={closeRef} type="button" className="csf-icon-btn" aria-label="Fermer le guide" onClick={close}>
                <X size={18} aria-hidden />
              </button>
            </div>
            <h2 id="csf-guide-title" className="csf-guide__title">{step.title}</h2>
            <p className="csf-guide__body">{step.body}</p>
            {step.cta ? <Link href={step.cta.href} className="csf-text-link" onClick={close}>{step.cta.label} <span aria-hidden>→</span></Link> : null}
            <div className="csf-guide__progress" aria-hidden>
              {page.steps.map((item, itemIndex) => (
                <span key={item.title} className={itemIndex <= index ? 'is-on' : ''} />
              ))}
            </div>
            <div className="csf-guide__actions">
              {index > 0 ? (
                <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={previous}>
                  <ArrowLeft size={15} aria-hidden /> Précédent
                </button>
              ) : (
                <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={close}>Passer</button>
              )}
              <button type="button" className="csf-btn csf-btn--gold csf-btn--sm" onClick={next}>
                {index < page.steps.length - 1 ? 'Suivant' : 'Terminer'}
                {index < page.steps.length - 1 ? <ArrowRight size={15} aria-hidden /> : null}
              </button>
            </div>
            <button type="button" className="csf-guide__disable" onClick={disable}>Ne plus afficher automatiquement</button>
          </div>
        </div>
      ) : null}
    </>
  );
}
