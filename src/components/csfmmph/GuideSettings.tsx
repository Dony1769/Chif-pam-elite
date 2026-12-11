'use client';

import { useEffect, useState } from 'react';
import { Compass, PlayCircle } from 'lucide-react';

const ENABLED_KEY = 'csf.guide.enabled';
const DISMISSED_KEY = 'csf.guide.dismissed';
const FORCE_KEY = 'csf.guide.force';

function readEnabled() {
  try {
    return window.localStorage.getItem(ENABLED_KEY) !== '0' && window.localStorage.getItem(DISMISSED_KEY) !== '1';
  } catch {
    return true;
  }
}

export function GuideSettings() {
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setEnabled(readEnabled()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const update = (value: boolean) => {
    try {
      window.localStorage.setItem(ENABLED_KEY, value ? '1' : '0');
      if (value) {
        window.localStorage.removeItem(DISMISSED_KEY);
        window.localStorage.setItem(FORCE_KEY, '1');
      } else {
        window.localStorage.removeItem(FORCE_KEY);
      }
    } catch {
      // Le réglage reste visuel si le stockage est bloqué.
    }
    setEnabled(value);
    window.dispatchEvent(new Event('csf-guide-change'));
    if (value) window.dispatchEvent(new Event('csf-guide-open'));
  };

  return (
    <div className="csf-guide-settings">
      <div className="csf-guide-settings__copy">
        <Compass size={18} aria-hidden />
        <div>
          <b>Guide de prise en main</b>
          <p>
            Affiche automatiquement les repères de chaque page pendant les premières 24 heures.
            Le bouton Aide reste disponible ensuite.
          </p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        className={`csf-switch${enabled ? ' is-on' : ''}`}
        onClick={() => update(!enabled)}
      >
        <span className="csf-switch__track" aria-hidden><span /></span>
        <span>{enabled ? 'Activé' : 'Désactivé'}</span>
      </button>
      <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={() => window.dispatchEvent(new Event('csf-guide-open'))}>
        <PlayCircle size={15} aria-hidden /> Revoir le guide de cette page
      </button>
    </div>
  );
}
