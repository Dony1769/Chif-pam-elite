'use client';

import { useEffect } from 'react';
import { isCsfSfx, playSfx } from '@/lib/csfmmph/sfx';

/**
 * Écoute les clics sur les actions de l'interface (boutons `csf-btn` et tout
 * élément portant `data-sfx`). Aucun son au survol ni au défilement : seuls
 * les gestes volontaires sonnent.
 */
export function CsfSoundRuntime() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // Next.js annule le clic natif de ses liens : ce n'est pas une raison de se taire.
      if (event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('button:disabled, [aria-disabled="true"]')) return;

      const explicit = target.closest<HTMLElement>('[data-sfx]');
      if (explicit) {
        const name = explicit.getAttribute('data-sfx');
        playSfx(isCsfSfx(name) ? name : 'tap');
        return;
      }
      if (target.closest('.csf-btn')) playSfx('tap');
    };

    document.addEventListener('click', onClick, { passive: true });
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
}
