import type { MatchdayCardRow } from '@/lib/csfmmph/matchday-card';

const TIMEOUT_MS = 2500;
const CREST_PX = 96;

type Resizer = { resize: (buffer: Buffer, size: number) => Promise<Buffer | null> };

let resizer: Resizer | null | undefined;

/** `sharp` réduit les écussons (souvent 500 Ko) à la taille d'affichage ; absent, on garde l'original. */
async function loadResizer(): Promise<Resizer | null> {
  if (resizer !== undefined) return resizer;
  try {
    const sharp = (await import('sharp')).default;
    resizer = {
      resize: async (buffer, size) => {
        try {
          return await sharp(buffer).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        } catch {
          return null;
        }
      },
    };
  } catch {
    resizer = null;
  }
  return resizer;
}

/**
 * Satori échoue sur une image distante injoignable : on télécharge les logos
 * nous-mêmes et on les passe en data URI, un logo manquant restant un simple vide.
 */
async function toDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: 3600 } });
    if (!response.ok) return null;
    const type = response.headers.get('content-type') ?? '';
    if (!type.startsWith('image/')) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    const sharp = await loadResizer();
    const resized = sharp ? await sharp.resize(buffer, CREST_PX) : null;
    const payload = resized ?? buffer;
    return `data:${resized ? 'image/png' : type};base64,${payload.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function inlineRowLogos(rows: MatchdayCardRow[]): Promise<MatchdayCardRow[]> {
  const urls = new Set<string>();
  for (const row of rows) {
    if (row.homeLogo) urls.add(row.homeLogo);
    if (row.awayLogo) urls.add(row.awayLogo);
  }

  const fetched = await Promise.all([...urls].map(async (url) => [url, await toDataUrl(url)] as const));
  const resolved = new Map(fetched);

  return rows.map((row) => ({
    ...row,
    homeLogo: row.homeLogo ? resolved.get(row.homeLogo) ?? null : null,
    awayLogo: row.awayLogo ? resolved.get(row.awayLogo) ?? null : null,
  }));
}
