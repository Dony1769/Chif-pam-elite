/**
 * Signature chromatique d'un player : une teinte stable, choisie dans la palette
 * des compétitions pour rester dans l'identité CSFMMPH.
 */
const MEMBER_PALETTE = [
  { accent: '216, 180, 90', accent2: '246, 230, 182' },
  { accent: '89, 182, 255', accent2: '191, 227, 255' },
  { accent: '143, 116, 255', accent2: '205, 188, 255' },
  { accent: '47, 214, 165', accent2: '169, 245, 220' },
  { accent: '255, 159, 69', accent2: '255, 215, 168' },
  { accent: '255, 107, 127', accent2: '255, 194, 202' },
];

function hash(code: string) {
  let value = 0;
  for (const char of code) value = (value * 31 + char.charCodeAt(0)) % 100000;
  return value;
}

export function memberAccentStyle(code: string): React.CSSProperties {
  const { accent, accent2 } = MEMBER_PALETTE[hash(code) % MEMBER_PALETTE.length];
  return {
    ['--csf-accent' as string]: `rgb(${accent})`,
    ['--csf-accent-2' as string]: `rgb(${accent2})`,
    ['--csf-accent-soft' as string]: `rgba(${accent}, 0.15)`,
    ['--csf-accent-ring' as string]: `rgba(${accent}, 0.45)`,
  };
}
