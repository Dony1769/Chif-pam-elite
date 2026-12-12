'use client';

import { createClient } from '@supabase/supabase-js';
import { useState, useTransition } from 'react';
import { setAvatarAction } from '@/app/csfmmph/actions';

export function AvatarUploader() {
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
        body: JSON.stringify({ bucket: 'csf-avatars', contentType: file.type, size: file.size }),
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
      formData.set('path', signed.path);
      startTransition(async () => {
        await setAvatarAction(formData);
      });
    } catch {
      setError('Envoi de l’image impossible.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="csf-field">
      <label className="csf-label" htmlFor="avatar">Photo de profil</label>
      <input
        className="csf-input"
        id="avatar"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={onChange}
        disabled={pending}
      />
      <span className="csf-hint">JPG, PNG ou WebP · 2 Mo maximum.</span>
      {pending ? <span className="csf-hint">Envoi en cours…</span> : null}
      {error ? <span className="csf-alert csf-alert--error">{error}</span> : null}
    </div>
  );
}
