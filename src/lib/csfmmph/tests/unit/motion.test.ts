import { decodeFrame } from '@/lib/csfmmph/motion';

describe('decodeFrame', () => {
  it('rend le texte intact une fois la résolution terminée', () => {
    expect(decodeFrame('Huitièmes de finale', 1)).toBe('Huitièmes de finale');
    expect(decodeFrame('Huitièmes de finale', 2)).toBe('Huitièmes de finale');
  });

  it('préserve la longueur et les espaces à chaque étape', () => {
    const text = 'PHASE FINALE';
    for (const progress of [0, 0.15, 0.5, 0.83]) {
      const frame = decodeFrame(text, progress, 'AB', () => 0);
      expect(frame).toHaveLength(text.length);
      expect(frame.split(' ')).toHaveLength(text.split(' ').length);
    }
  });

  it('résout les premiers caractères avant les suivants', () => {
    const frame = decodeFrame('ABCD', 0.5, 'X', () => 0);
    expect(frame).toBe('ABXX');
  });

  it('laisse le texte tel quel sans alphabet de substitution', () => {
    expect(decodeFrame('ABCD', 0.2, '')).toBe('ABCD');
  });

  it('ne produit jamais un caractère absent de l’alphabet', () => {
    const frame = decodeFrame('ABCDEF', 0, 'ab', () => 0.999);
    expect(frame).toMatch(/^[ab]+$/);
  });
});
