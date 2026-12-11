'use client';

import { createClient } from '@supabase/supabase-js';
import { useState } from 'react';

export function ClubLogoField({ initialPath = '' }: { initialPath?: string }) {
  const [path, setPath] = useState(initialPath);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch('/api/csfmmph/uploads/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bucket: 'csf-club-logos', contentType: file.type, size: file.size }),
      });
      const signed = (await response.json()) as { ok: boolean; message?: string; bucket?: string; path?: string; token?: string };
      if (!response.ok || !signed.ok || !signed.bucket || !signed.path || !signed.token) {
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
      setPath(signed.path);
    } catch {
      setError('Envoi de l’image impossible.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="csf-field">
      <input type="hidden" name="logoPath" value={path} />
      <label className="csf-label" htmlFor="clubLogo">Logo du club</label>
      <input className="csf-input" id="clubLogo" type="file" accept="image/jpeg,image/png,image/webp" onChange={onChange} disabled={pending} />
      {path ? <span className="csf-hint">Logo enregistré : {path}</span> : null}
      {pending ? <span className="csf-hint">Envoi…</span> : null}
      {error ? <span className="csf-small" style={{ color: 'var(--csf-danger)' }}>{error}</span> : null}
    </div>
  );
}
