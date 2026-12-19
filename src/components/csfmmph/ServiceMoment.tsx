'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CsfEmblem } from './CsfEmblem';

/**
 * Panneau de repli quand Supabase ne répond pas. Une page de championnat est un
 * rendu lourd : une coupure transitoire ne doit pas coûter la page entière, juste
 * un bouton pour réessayer.
 */
export function ServiceMoment({ scope }: { scope: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <section className="csf-not-found" role="status">
      <div className="csf-not-found__seal" aria-hidden>
        <CsfEmblem size={96} />
      </div>
      <div className="csf-kicker">Service momentanément indisponible</div>
      <h1 className="csf-h1">La base n’a pas répondu à temps.</h1>
      <p className="csf-lead">
        Rien n’est perdu : le {scope} est intact. Réessayez dans un instant.
      </p>
      <div className="csf-actions">
        <button
          type="button"
          className="csf-btn csf-btn--gold"
          disabled={pending}
          onClick={() => {
            setPending(true);
            router.refresh();
            setTimeout(() => setPending(false), 2500);
          }}
        >
          {pending ? 'Nouvelle tentative…' : 'Réessayer'}
        </button>
      </div>
    </section>
  );
}
