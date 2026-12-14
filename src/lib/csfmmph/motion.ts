/**
 * Décodeur de micro-label : le texte se résout caractère par caractère.
 *
 * Utilisé par `CsfMotionRuntime` pour les libellés d'archive (kickers,
 * en-têtes). La longueur et les espaces sont toujours préservés : aucun
 * décalage de mise en page pendant l'animation.
 */

const DEFAULT_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/·—';

export function decodeFrame(
  text: string,
  progress: number,
  glyphs: string = DEFAULT_GLYPHS,
  random: () => number = Math.random,
): string {
  if (progress >= 1) return text;
  if (!glyphs.length) return text;

  const settled = Math.floor(Math.max(0, progress) * text.length);
  let output = '';

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (index < settled || char === ' ') {
      output += char;
      continue;
    }
    output += glyphs[Math.floor(random() * glyphs.length)] ?? char;
  }

  return output;
}
