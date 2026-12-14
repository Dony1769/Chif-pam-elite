'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ShieldCheck } from 'lucide-react';

export type ConfirmDetail = { label: string; value: React.ReactNode };

export type ConfirmOptions = {
  title: string;
  body?: React.ReactNode;
  details?: ConfirmDetail[];
  note?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
};

type ConfirmDialogProps = {
  options: ConfirmOptions;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ options, onConfirm, onCancel }: ConfirmDialogProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<Element | null>(null);
  const danger = options.tone === 'danger';

  useEffect(() => {
    restoreRef.current = document.activeElement;
    confirmRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab' || !cardRef.current) return;
      const focusable = cardRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea');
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

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (restoreRef.current instanceof HTMLElement) restoreRef.current.focus();
    };
  }, [onCancel]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="csf-confirm" data-tone={danger ? 'danger' : 'default'}>
      <button type="button" className="csf-confirm__backdrop" aria-label="Annuler" onClick={onCancel} />
      <div
        ref={cardRef}
        className="csf-confirm__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="csf-confirm-title"
        aria-describedby={options.body ? 'csf-confirm-body' : undefined}
      >
        <span className="csf-confirm__icon" aria-hidden>
          {danger ? <AlertTriangle size={20} /> : <ShieldCheck size={20} />}
        </span>
        <div className="csf-confirm__content">
          <div className="csf-kicker">{danger ? 'Action définitive' : 'Confirmation'}</div>
          <h2 className="csf-confirm__title" id="csf-confirm-title">{options.title}</h2>
          {options.body ? <p className="csf-confirm__body" id="csf-confirm-body">{options.body}</p> : null}
          {options.details && options.details.length > 0 ? (
            <dl className="csf-confirm__details">
              {options.details.map((detail) => (
                <div key={detail.label} className="csf-confirm__detail">
                  <dt>{detail.label}</dt>
                  <dd>{detail.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {options.note ? <p className="csf-confirm__note">{options.note}</p> : null}
        </div>
        <div className="csf-confirm__actions">
          <button type="button" className="csf-btn csf-btn--ghost" onClick={onCancel}>
            {options.cancelLabel ?? 'Annuler'}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`csf-btn ${danger ? 'csf-btn--danger' : 'csf-btn--gold'}`}
            onClick={onConfirm}
          >
            {options.confirmLabel ?? 'Confirmer'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
