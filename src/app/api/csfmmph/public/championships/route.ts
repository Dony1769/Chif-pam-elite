import { NextResponse } from 'next/server';
import { listChampionships } from '@/server/csfmmph/data';

export async function GET() {
  const championships = await listChampionships();
  return NextResponse.json(
    {
      data: championships.map((championship) => ({
        id: championship.id,
        slug: championship.slug,
        name: championship.name,
        short_name: championship.short_name,
        description: championship.description,
        logo_path: championship.logo_path,
        kind: championship.kind,
        tier: championship.tier,
        is_permanent: championship.is_permanent,
        sort_order: championship.sort_order,
        status: championship.status,
        created_at: championship.created_at,
        updated_at: championship.updated_at,
      })),
    },
    { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
  );
}
