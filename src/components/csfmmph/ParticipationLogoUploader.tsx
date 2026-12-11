'use client';

import { createClient } from '@supabase/supabase-js';
import { useState, useTransition } from 'react';
import { attachParticipationLogoAction, clearParticipationLogoAction } from '@/app/csfmmph/actions';
import { CsfLogo } from '@/components/csfmmph/ui';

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
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      const signResponse = await fetch('/api/csfmmph/uploads/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bucket: 'csf-participation-logos',
          contentType: file.type,
          size: file.size,
          participationId,
        }),
      });
      const signed = (await signResponse.json()) as {
        ok: boolean; message?: string; bucket?: string; path?: string; token?: string;
      };
      if (!signResponse.ok || !signed.ok || !signed.bucket || !signed.path || !signed.token) {
        setError(signed.message ?? 'Envoi impossible.');
        return;
      }

      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
        { auth: { persistSession: false } },
      );
      const { error: uploadError } = await supabase.storage
        .from(signed.bucket)
        .uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type });

      if (uploadError) {
        setError('Envoi de l’image impossible.');
        return;
      }

      const formData = new FormData();
      formData.set('participationId', participationId);
      formData.set('seasonId', seasonId);
      formData.set('path', signed.path);
      formData.set('mimeType', file.type);
      formData.set('byteSize', String(file.size));
      startTransition(() => attachParticipationLogoAction(formData));
    } catch {
      setError('Envoi de l’image impossible.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="csf-field">
      <div className="csf-row" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <CsfLogo path={currentPath ?? null} name={name} size="lg" />
        <div className="csf-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="csf-btn csf-btn--gold csf-btn--sm" htmlFor={`logo-${participationId}`}>
            {currentPath ? 'Changer l’image' : 'Choisir une image'}
          </label>
          <input
            className="csf-sr-only"
            id={`logo-${participationId}`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`Choisir le logo de ${name}`}
            onChange={onChange}
            disabled={pending}
          />
          {currentPath ? (
            <form action={clearParticipationLogoAction}>
              <input type="hidden" name="participationId" value={participationId} />
              <input type="hidden" name="seasonId" value={seasonId} />
              <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit" disabled={pending}>
                Retirer le logo
              </button>
            </form>
          ) : null}
        </div>
      </div>
      <span className="csf-hint">JPEG, PNG ou WebP · 2 Mo maximum · visible uniquement dans ce championnat.</span>
      {pending ? <span className="csf-hint">Envoi de l’image…</span> : null}
      {error ? <span className="csf-small" style={{ color: 'var(--csf-danger)' }}>{error}</span> : null}
    </div>
  );
}
