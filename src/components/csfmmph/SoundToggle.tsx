'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { playSfx, setSoundEnabled, soundEnabled, subscribeSound } from '@/lib/csfmmph/sfx';

export function CsfSoundToggle() {
  const on = useSyncExternalStore(subscribeSound, soundEnabled, () => true);

  const toggle = () => {
    if (on) playSfx('tap');
    setSoundEnabled(!on);
  };

  return (
    <button
      type="button"
      className={`csf-sound${on ? ' is-on' : ''}`}
      data-sfx="tap"
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? 'Couper les sons de l’interface' : 'Activer les sons de l’interface'}
      title={on ? 'Sons activés' : 'Sons coupés'}
    >
      {on ? <Volume2 size={15} aria-hidden /> : <VolumeX size={15} aria-hidden />}
      <span className="csf-sound__label">{on ? 'Son' : 'Muet'}</span>
    </button>
  );
}
