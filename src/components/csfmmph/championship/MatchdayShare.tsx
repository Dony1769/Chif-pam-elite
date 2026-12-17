'use client';

import { Download, ImageDown, Link2, Share2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { matchdayCardFilename, matchdayCardPath } from '@/lib/csfmmph/matchday-card';

type Feedback = 'idle' | 'loading' | 'ready' | 'shared' | 'saved' | 'copied' | 'error';

/**
 * Partage d'une journée en image : le PNG est rendu côté serveur
 * (`/api/csfmmph/matchday-card`), donc les scores du moment — matchs ouverts
 * compris — sortent tels quels, sans capture d'écran.
 */
export function MatchdayShare({
  slug,
  seasonId,
  matchday,
  label,
  championship,
}: {
  slug: string;
  seasonId: string;
  matchday: number;
  label: string;
  championship: string;
}) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>('idle');
  const [error, setError] = useState<string | null>(null);

  const src = matchdayCardPath({ slug, seasonId, matchday, version });
  const filename = matchdayCardFilename({ slug, matchday });
  const title = `${championship} · ${label}`;

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, close]);

  function start() {
    setVersion(Date.now());
    setFeedback('loading');
    setError(null);
    setOpen(true);
  }

  async function fetchImage() {
    const response = await fetch(src, { cache: 'no-store' });
    if (!response.ok) throw new Error('L’image n’a pas pu être générée.');
    return response.blob();
  }

  async function download() {
    try {
      const blob = await fetchImage();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setFeedback('saved');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Téléchargement impossible.');
      setFeedback('error');
    }
  }

  async function share() {
    try {
      const blob = await fetchImage();
      const file = new File([blob], filename, { type: 'image/png' });
      const canShareFiles = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({ files: [file], title, text: `${title} — CSFMMPH` });
        setFeedback('shared');
        return;
      }
      await download();
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Partage impossible.');
      setFeedback('error');
    }
  }

  async function copyImage() {
    try {
      const blob = await fetchImage();
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('Copie d’image non prise en charge.');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setFeedback('copied');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Copie impossible.');
      setFeedback('error');
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(src, window.location.origin).toString());
      setFeedback('copied');
    } catch {
      setError('Copie impossible. Sélectionnez le lien dans la barre d’adresse.');
      setFeedback('error');
    }
  }

  const message =
    feedback === 'saved' ? 'Image enregistrée dans vos téléchargements.'
      : feedback === 'shared' ? 'Image partagée.'
        : feedback === 'copied' ? 'Copié dans le presse-papiers.'
          : feedback === 'error' ? error ?? 'Action impossible.'
            : '';

  return (
    <>
      <button
        type="button"
        className="csf-ch-share-btn"
        onClick={start}
        aria-haspopup="dialog"
        data-csf-tour="matchday-share"
      >
        <Share2 size={14} strokeWidth={2.2} aria-hidden />
        Partager {label} en image
      </button>

      {open
        ? createPortal(
            <div
              className="csf-ch-dialog"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) close();
              }}
            >
              <div className="csf-ch-dialog__card csf-ch-share__card" role="dialog" aria-modal="true" aria-label={`Partager ${label}`}>
                <div className="csf-ch-dialog__head">
                  <div>
                    <h2 className="csf-ch-dialog__title">Partager {label}</h2>
                    <p className="csf-ch-dialog__meta">{championship} · image prête à envoyer</p>
                  </div>
                  <button type="button" className="csf-ch-dialog__close" onClick={close} aria-label="Fermer">
                    <X size={16} strokeWidth={2.4} aria-hidden />
                  </button>
                </div>

                <div className="csf-ch-share__frame">
                  {feedback === 'loading' ? <span className="csf-ch-share__loader" aria-hidden /> : null}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`${championship} — ${label}`}
                    className={`csf-ch-share__img${feedback === 'loading' ? ' is-loading' : ''}`}
                    onLoad={() => setFeedback((current) => (current === 'loading' ? 'ready' : current))}
                    onError={() => {
                      setError('L’image n’a pas pu être générée.');
                      setFeedback('error');
                    }}
                  />
                </div>

                <div className="csf-ch-share__actions">
                  <button type="button" className="csf-btn csf-btn--gold csf-btn--sm" onClick={share}>
                    <Share2 size={14} strokeWidth={2.2} aria-hidden /> Partager…
                  </button>
                  <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={download}>
                    <Download size={14} strokeWidth={2.2} aria-hidden /> Télécharger
                  </button>
                  <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={copyImage}>
                    <ImageDown size={14} strokeWidth={2.2} aria-hidden /> Copier l’image
                  </button>
                  <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={copyLink}>
                    <Link2 size={14} strokeWidth={2.2} aria-hidden /> Copier le lien
                  </button>
                </div>

                <p className={`csf-ch-share__status${feedback === 'error' ? ' is-error' : ''}`} role="status" aria-live="polite">
                  {message}
                </p>
                <p className="csf-ch-share__hint">
                  L’image reprend les scores du moment : matchs ouverts, résultats validés ou rencontres à venir.
                </p>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
