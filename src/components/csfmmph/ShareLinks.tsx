'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { csfShareMessage, sharePanelBox, type SharePanelBox } from '@/lib/csfmmph/share';

type ShareLinksProps = {
  url: string;
  title: string;
  text?: string;
  label?: string;
  align?: 'left' | 'right';
};

const MARGIN = 12;

function shareTargets(url: string, message: string) {
  const encodedUrl = encodeURIComponent(url);
  const encodedMessage = encodeURIComponent(message);
  return {
    whatsapp: `https://wa.me/?text=${encodedMessage}`,
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(message)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(message)}&url=${encodedUrl}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
  };
}

function sameBox(left: SharePanelBox | null, right: SharePanelBox) {
  return Boolean(left) && left!.top === right.top && left!.bottom === right.bottom
    && left!.left === right.left && left!.width === right.width;
}

/**
 * Panneau de partage rendu dans un portail et positionné en `fixed` : les héros
 * des pages (`overflow: hidden`, `isolation: isolate`) rognaient le panneau
 * quand il vivait dans leur flux. Ici, aucun ancêtre ne peut plus le couper ni
 * le passer derrière.
 */
export function ShareLinks({ url, title, text, label = 'Partager', align = 'right' }: ShareLinksProps) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<SharePanelBox | null>(null);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const message = text ? `${text}\n${url}` : csfShareMessage(title, url);
  const targets = shareTargets(url, message);

  const place = useCallback((): SharePanelBox => {
    const trigger = triggerRef.current;
    if (!trigger) return { top: MARGIN, left: MARGIN, width: 330 };
    const rect = trigger.getBoundingClientRect();
    return sharePanelBox({
      trigger: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      align,
      height: panelRef.current?.offsetHeight ?? 0,
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    const next = place();
    // Position calculée depuis le DOM mesuré : c'est le seul état à synchroniser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBox((current) => (sameBox(current, next) ? current : next));
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setFailed(false);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 3200);
    } catch {
      setFailed(true);
      setCopied(false);
    }
  }

  async function share() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: message, url });
      } catch {
        // L’utilisateur a annulé le partage natif : aucun message d’erreur nécessaire.
      }
      return;
    }
    await copyLink();
  }

  return (
    <div className={`csf-share csf-share--${align}`}>
      <button
        ref={triggerRef}
        type="button"
        className="csf-btn csf-btn--ghost csf-btn--sm csf-share__trigger"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </button>

      {open
        ? createPortal(
            <div
              ref={panelRef}
              className="csf-share__panel"
              role="dialog"
              aria-label={`Partager ${title}`}
              style={{
                top: box?.top,
                bottom: box?.bottom,
                left: box?.left ?? MARGIN,
                width: box?.width ?? 330,
                visibility: box ? 'visible' : 'hidden',
              }}
            >
              <p className="csf-share__hint">Envoyez ce lien sur WhatsApp, Telegram ou copiez-le.</p>
              <div className="csf-share__grid">
                <button type="button" className="csf-share__btn" onClick={share}>
                  Partager…
                </button>
                <button type="button" className="csf-share__btn" onClick={copyLink}>
                  {copied ? 'Lien copié' : 'Copier le lien'}
                </button>
                <a className="csf-share__btn" href={targets.whatsapp} target="_blank" rel="noreferrer noopener">WhatsApp</a>
                <a className="csf-share__btn" href={targets.telegram} target="_blank" rel="noreferrer noopener">Telegram</a>
                <a className="csf-share__btn" href={targets.x} target="_blank" rel="noreferrer noopener">X</a>
                <a className="csf-share__btn" href={targets.facebook} target="_blank" rel="noreferrer noopener">Facebook</a>
              </div>
              <p className="csf-share__status" role="status" aria-live="polite">
                {failed ? 'Copie impossible. Sélectionnez le lien ci-dessous.' : copied ? 'Lien copié dans le presse-papiers.' : ''}
              </p>
              <input
                className="csf-input csf-share__url"
                readOnly
                value={url}
                aria-label="Lien à partager"
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
