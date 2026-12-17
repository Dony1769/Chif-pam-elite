import type { MatchdayCardRow } from '@/lib/csfmmph/matchday-card';

const TIMEOUT_MS = 2500;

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
    return `data:${type};base64,${buffer.toString('base64')}`;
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
