'use client';

import { useEffect, useRef, useState } from 'react';
import { csfShareMessage } from '@/lib/csfmmph/share';

type ShareLinksProps = {
  url: string;
  title: string;
  text?: string;
  label?: string;
  align?: 'left' | 'right';
};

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

export function ShareLinks({ url, title, text, label = 'Partager', align = 'right' }: ShareLinksProps) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const message = text ? `${text}\n${url}` : csfShareMessage(title, url);
  const targets = shareTargets(url, message);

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
    <details className={`csf-share csf-share--${align}`}>
      <summary className="csf-btn csf-btn--ghost csf-btn--sm">{label}</summary>
      <div className="csf-share__panel">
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
        <input className="csf-input csf-share__url" readOnly value={url} aria-label="Lien à partager" onFocus={(event) => event.currentTarget.select()} />
      </div>
    </details>
  );
}
