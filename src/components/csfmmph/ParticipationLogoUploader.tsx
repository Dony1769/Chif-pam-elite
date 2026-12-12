'use client';

import { Loader2, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useCsfToast } from '@/components/csfmmph/ActionForm';
import { CsfLogo } from '@/components/csfmmph/ui';

type ApiReply = { ok: boolean; message?: string };

export function ParticipationLogoUploader({
  participationId,
  seasonId,
  name,
  currentPath,
}: {
  participationId: string;
  seasonId: string;
  name: string;
  currentPath?: string | null;
}) {
  const router = useRouter();
  const notify = useCsfToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function send(intent: 'upload' | 'remove') {
    setError(null);
    const body = new FormData();
    body.set('participationId', participationId);
    body.set('seasonId', seasonId);
    if (intent === 'remove') {
      body.set('intent', 'remove');
    } else {
      const file = inputRef.current?.files?.[0];
      if (!file) {
        setError('Choisissez une image avant d’envoyer.');
        return;
      }
      body.set('file', file);
    }

    setBusy(intent);
    try {
      const response = await fetch('/api/csfmmph/participation-logo', { method: 'POST', body });
      const data = (await response.json().catch(() => ({ ok: false }))) as ApiReply;
      if (!response.ok || !data.ok) {
        const message = data.message ?? 'Envoi impossible.';
        setError(message);
        notify('error', message);
        return;
      }
      notify('ok', data.message ?? 'Logo enregistré.');
      setPreview(null);
      if (inputRef.current) inputRef.current.value = '';
      router.refresh();
    } catch {
      setError('Envoi impossible. Vérifiez votre connexion.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="csf-field">
      <div className="csf-logo-editor">
        <div className="csf-logo-editor__preview">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="csf-logo csf-logo--lg" src={preview} alt="" width={52} height={52} />
          ) : (
            <CsfLogo path={currentPath ?? null} name={name} size="lg" />
          )}
        </div>

        <div className="csf-logo-editor__actions">
          <label className="csf-file" htmlFor={`logo-${participationId}`}>
            <Upload size={15} aria-hidden />
            <span>{currentPath ? 'Choisir une autre image' : 'Choisir une image'}</span>
            <input
              ref={inputRef}
              className="csf-file__input"
              id={`logo-${participationId}`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                setPreview(file ? URL.createObjectURL(file) : null);
                setError(null);
              }}
            />
          </label>

          <button
            type="button"
            className="csf-btn csf-btn--gold csf-btn--sm"
            onClick={() => send('upload')}
            disabled={busy !== null}
          >
            {busy === 'upload' ? <Loader2 size={15} className="csf-spin" aria-hidden /> : null}
            {currentPath ? 'Remplacer le logo' : 'Envoyer le logo'}
          </button>

          {currentPath ? (
            <button
              type="button"
              className="csf-btn csf-btn--ghost csf-btn--sm"
              onClick={() => send('remove')}
              disabled={busy !== null}
            >
              {busy === 'remove' ? <Loader2 size={15} className="csf-spin" aria-hidden /> : <Trash2 size={15} aria-hidden />}
              Retirer le logo
            </button>
          ) : null}
        </div>
      </div>
      {error ? <span className="csf-hint csf-hint--warn" role="alert">{error}</span> : null}
      <span className="csf-hint">
        JPEG, PNG ou WebP · 2 Mo maximum · s’affiche devant le nom du player dans le classement de ce championnat,
        jamais sur son profil.
      </span>
    </div>
  );
}
