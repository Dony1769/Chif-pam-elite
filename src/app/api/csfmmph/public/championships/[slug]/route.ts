import { NextResponse } from 'next/server';
import { getChampionshipBySlug, listSeasons } from '@/server/csfmmph/data';

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const championship = await getChampionshipBySlug(slug);
  if (!championship) {
    return NextResponse.json({ error: 'Championnat introuvable.' }, { status: 404 });
  }
  const seasons = await listSeasons(championship.id);
  return NextResponse.json(
    { data: { championship, seasons } },
    { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
  );
}
