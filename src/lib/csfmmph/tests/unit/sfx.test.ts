import { isCsfSfx, parseStoredSound, playSfx, sfxForAttributes, soundEnabled, toastSfx } from '../../sfx';

describe('sound design', () => {
  it('reconnaît les sons déclarés et rien d’autre', () => {
    expect(isCsfSfx('tap')).toBe(true);
    expect(isCsfSfx('success')).toBe(true);
    expect(isCsfSfx('error')).toBe(true);
    expect(isCsfSfx('trophy')).toBe(true);
    expect(isCsfSfx('coin')).toBe(false);
    expect(isCsfSfx(null)).toBe(false);
  });

  it('ne coupe le son que sur la valeur « off »', () => {
    expect(parseStoredSound('off')).toBe(false);
    expect(parseStoredSound('on')).toBe(true);
    expect(parseStoredSound(null)).toBe(true);
  });

  it('choisit le son d’un élément : data-sfx prioritaire, mailloche pour un bouton', () => {
    expect(sfxForAttributes('trophy', false)).toBe('trophy');
    expect(sfxForAttributes('trophy', true)).toBe('trophy');
    expect(sfxForAttributes(null, true)).toBe('tap');
    expect(sfxForAttributes('bogus', true)).toBe('tap');
    expect(sfxForAttributes(null, false)).toBeNull();
  });

  it('associe chaque retour de formulaire à son timbre', () => {
    expect(toastSfx('ok')).toBe('success');
    expect(toastSfx('error')).toBe('error');
  });

  it('reste silencieux et sans erreur hors navigateur', () => {
    expect(soundEnabled()).toBe(false);
    expect(() => playSfx('trophy')).not.toThrow();
  });
});
