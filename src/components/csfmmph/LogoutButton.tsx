'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function LogoutButton({ className = 'csf-btn csf-btn--ghost csf-btn--sm', onDone }: { className?: string; onDone?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch('/api/csfmmph/auth/logout', { method: 'POST' }).catch(() => undefined);
        router.push('/csfmmph');
        router.refresh();
        onDone?.();
      }}
    >
      {busy ? 'Déconnexion…' : 'Déconnexion'}
    </button>
  );
}
