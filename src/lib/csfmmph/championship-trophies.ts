/**
 * Chaque championnat a son trophée. La silhouette vient du format (grandes
 * oreilles, globe, bouclier, coupe) et la palette du championnat, pour qu'un
 * palmarès se lise d'un coup d'œil sans passer par le nom.
 */

export type TrophyVariant = 'champions' | 'world' | 'shield' | 'bowl' | 'cup' | 'super';

export type TrophyDesign = {
  variant: TrophyVariant;
  /** Métal du trophée, du haut vers le bas. */
  metal: [string, string];
  /** Lueur portée par le socle. */
  glow: string;
};

type Palette = Pick<TrophyDesign, 'metal' | 'glow'>;

const PALETTES = {
  or: { metal: ['#f9edc0', '#c8982f'], glow: 'rgba(216, 180, 90, 0.42)' },
  argent: { metal: ['#f4f7fd', '#8d9db8'], glow: 'rgba(176, 196, 226, 0.38)' },
  bleu: { metal: ['#d3e6ff', '#5b87cb'], glow: 'rgba(120, 170, 255, 0.36)' },
  rose: { metal: ['#ffdbe0', '#c2566a'], glow: 'rgba(255, 140, 160, 0.34)' },
  jade: { metal: ['#d9f7e8', '#3f9b78'], glow: 'rgba(110, 220, 180, 0.32)' },
  violet: { metal: ['#e8dcff', '#7a5ec9'], glow: 'rgba(170, 140, 255, 0.34)' },
} satisfies Record<string, Palette>;

export type PaletteKey = keyof typeof PALETTES;

const BY_SLUG: Record<string, { palette: PaletteKey; variant: TrophyVariant }> = {
  'csfmmph-bundesliga': { palette: 'rose', variant: 'bowl' },
  'csfmmph-la-liga': { palette: 'or', variant: 'bowl' },
  'csfmmph-ligue-1': { palette: 'bleu', variant: 'shield' },
  'csfmmph-premier-league': { palette: 'violet', variant: 'shield' },
  'csfmmph-serie-a': { palette: 'jade', variant: 'shield' },
  'csfmmph-ligue-des-champions': { palette: 'argent', variant: 'champions' },
  'barrage-ligue-des-champions': { palette: 'argent', variant: 'champions' },
  'coupe-du-monde-csfmmph': { palette: 'or', variant: 'world' },
  'ligue-des-nations-csfmmph': { palette: 'bleu', variant: 'cup' },
  'supercoupe-csfmmph': { palette: 'argent', variant: 'super' },
  'coupe-nouvel-an': { palette: 'jade', variant: 'cup' },
  'coupe-nouvelle-saison': { palette: 'or', variant: 'cup' },
  'week-end-challenge': { palette: 'violet', variant: 'cup' },
};

const PALETTE_ORDER: PaletteKey[] = ['or', 'argent', 'bleu', 'rose', 'jade', 'violet'];

export type TrophyChampionship = {
  slug?: string | null;
  name?: string | null;
  kind?: string | null;
};

function hash(value: string): number {
  let total = 0;
  for (let index = 0; index < value.length; index += 1) {
    total = (total * 31 + value.charCodeAt(index)) % 100000;
  }
  return total;
}

function variantFromKind(kind?: string | null): TrophyVariant {
  if (kind === 'cup') return 'cup';
  if (kind === 'special') return 'world';
  return 'shield';
}

export function trophyDesign(championship: TrophyChampionship): TrophyDesign {
  const slug = (championship.slug ?? '').trim().toLowerCase();
  const name = (championship.name ?? '').trim().toLowerCase();

  const known = BY_SLUG[slug];
  if (known) return { variant: known.variant, ...PALETTES[known.palette] };

  // Armoire CSFMMPH : les distinctions d'édition n'ont pas de championnat.
  if (name === 'csfmmph') return { variant: 'world', ...PALETTES.or };

  if (name.includes('champions')) return { variant: 'champions', ...PALETTES.argent };
  if (name.includes('monde') || name.includes('world')) return { variant: 'world', ...PALETTES.or };
  if (name.includes('super')) return { variant: 'super', ...PALETTES.argent };
  if (name.includes('coupe')) return { variant: 'cup', ...PALETTES.or };
  if (name.includes('ligue') || name.includes('league')) return { variant: 'shield', ...PALETTES.bleu };

  const palette = PALETTE_ORDER[hash(slug || name) % PALETTE_ORDER.length];
  return { variant: variantFromKind(championship.kind), ...PALETTES[palette] };
}

/** Identifiant stable pour les dégradés SVG (un même championnat garde son métal). */
export function trophyGradientId(championship: TrophyChampionship): string {
  const base = (championship.slug ?? championship.name ?? 'trophee')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `csf-trophy-${base || 'trophee'}`;
}
