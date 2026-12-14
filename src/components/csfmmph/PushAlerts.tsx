'use client';

import { useState } from 'react';
import { useCsfPush } from '@/hooks/useCsfPush';

export function PushAlerts() {
  const push = useCsfPush();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      if (push.subscribed) await push.unsubscribe();
      else await push.subscribe();
    } catch {
      /* l'erreur est déjà affichée par le hook */
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || push.loading || push.needsInstall || !push.supported || push.blocked || !push.configured;

  return (
    <div className="csf-push">
      <div className="csf-push__body">
        <p className="csf-push__lead">
          Résultats validés, inscriptions ouvertes, communiqués officiels et clôtures de saison :
          la notification arrive sur ce téléphone, même quand le site est fermé.
        </p>

        {!push.configured ? (
          <p className="csf-hint">Les alertes ne sont pas encore ouvertes sur cette version du site.</p>
        ) : push.needsInstall ? (
          <p className="csf-hint">
            Sur iPhone et iPad, Apple n’autorise les alertes qu’une fois le site installé :
            appuyez sur <b>Partager</b>, puis <b>Sur l’écran d’accueil</b>, et rouvrez CSFMMPH
            depuis cette icône.
          </p>
        ) : !push.supported ? (
          <p className="csf-hint">
            Ce navigateur ne gère pas les notifications push. Sur ordinateur, utilisez Chrome,
            Edge ou Firefox ; sur Android, Chrome.
          </p>
        ) : push.blocked ? (
          <p className="csf-hint">
            Les notifications sont bloquées pour ce site. Ouvrez les réglages du navigateur,
            autorisez les notifications pour chifpam.com, puis rechargez cette page.
          </p>
        ) : push.subscribed ? (
          <p className="csf-hint">Alertes actives sur cet appareil.</p>
        ) : (
          <p className="csf-hint">Aucune alerte sur cet appareil pour le moment.</p>
        )}

        {push.error ? <div className="csf-alert csf-alert--error">{push.error}</div> : null}
      </div>

      <button
        type="button"
        className={push.subscribed ? 'csf-btn csf-btn--ghost csf-btn--sm' : 'csf-btn csf-btn--gold csf-btn--sm'}
        onClick={toggle}
        disabled={disabled}
        aria-busy={busy || push.loading}
      >
        {push.subscribed ? 'Désactiver les alertes' : 'Activer les alertes'}
      </button>
    </div>
  );
}
