'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';

export default function CsfError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[CSFMMPH]', error);
  }, [error]);

  return (
    <section className="csf-not-found" role="alert">
      <div className="csf-not-found__seal" aria-hidden>
        <CsfEmblem size={96} />
      </div>
      <div className="csf-kicker">Incident</div>
      <h1 className="csf-h1">Cette page a perdu le fil de son histoire.</h1>
      <p className="csf-lead">
        Une erreur inattendue a interrompu l’affichage. Le registre est intact : réessayez, puis
        revenez au livre officiel de la CSFMMPH si le problème persiste.
      </p>
      <div className="csf-actions">
        {/* `reset()` rejoue le rendu avec le paquet déjà chargé : après un
            déploiement, les identifiants d'action ont changé et il faut recharger. */}
        <button type="button" className="csf-btn csf-btn--gold" onClick={() => window.location.reload()}>
          Recharger la page
        </button>
        <button type="button" className="csf-btn csf-btn--ghost" onClick={reset}>
          Réessayer sans recharger
        </button>
        <Link href="/csfmmph" className="csf-btn csf-btn--ghost">Retour à l’accueil</Link>
      </div>
      {error.digest ? <p className="csf-kicker">Référence : {error.digest}</p> : null}
    </section>
  );
}
