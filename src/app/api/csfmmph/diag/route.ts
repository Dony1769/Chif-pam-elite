import { NextResponse } from 'next/server';
import { csfPublicClient } from '@/server/csfmmph/client';

export const dynamic = 'force-dynamic';

// Diagnostic temporaire : vérifie l'état réel de la base (migrations + catalogue).
const TOKEN = 'k7f3q9w2m8x4t6r1';

const PROBE_MATCH = '00000000-0000-0000-0000-000000000000';
const PROBE_SEASON = '00000000-0000-0000-0000-000000000000';

type RpcError = { code?: string; message?: string };

async function probe(label: string, run: () => PromiseLike<{ error: RpcError | null }>) {
  try {
    const { error } = await run();
    if (!error) return { [label]: 'exists' };
    return { [label]: { code: error.code ?? null, message: error.message ?? null } };
  } catch (error) {
    return { [label]: { thrown: String(error) } };
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get('token') !== TOKEN) {
    return new NextResponse('Not found', { status: 404 });
  }

  const db = csfPublicClient();
  if (!db) return NextResponse.json({ error: 'env incomplete' });

  const clubs = await db.from('csf_clubs').select('league_name').eq('active', true);
  const seasonClubs = await db.from('csf_season_clubs').select('season_id').eq('active', true);
  const seasons = await db.from('csf_seasons').select('id,label,status').neq('status', 'archived');
  const championships = await db.from('csf_championships').select('id,name,slug');

  const byLeague: Record<string, number> = {};
  for (const row of (clubs.data ?? []) as Array<{ league_name: string | null }>) {
    const key = row.league_name ?? '∅';
    byLeague[key] = (byLeague[key] ?? 0) + 1;
  }
  const perSeason: Record<string, number> = {};
  for (const row of (seasonClubs.data ?? []) as Array<{ season_id: string }>) {
    perSeason[row.season_id] = (perSeason[row.season_id] ?? 0) + 1;
  }

  const rpc = {
    ...(await probe('csf_save_live_result', () =>
      db.rpc('csf_save_live_result', { p_match_id: PROBE_MATCH, p_home_score: 0, p_away_score: 0 }),
    )),
    ...(await probe('csf_seed_season_clubs', () => db.rpc('csf_seed_season_clubs', { p_season_id: PROBE_SEASON }))),
    ...(await probe('csf_fill_season_clubs', () => db.rpc('csf_fill_season_clubs', { p_season_id: PROBE_SEASON }))),
  };

  return NextResponse.json({
    errors: {
      clubs: clubs.error?.message ?? null,
      seasonClubs: seasonClubs.error?.message ?? null,
      seasons: seasons.error?.message ?? null,
      championships: championships.error?.message ?? null,
    },
    counts: {
      clubs: clubs.data?.length ?? null,
      seasonClubs: seasonClubs.data?.length ?? null,
      seasons: seasons.data?.length ?? null,
      championships: championships.data?.length ?? null,
    },
    byLeague,
    seasonsState: (seasons.data ?? []).map((season) => ({
      label: season.label as string,
      status: season.status as string,
      clubs: perSeason[season.id as string] ?? 0,
    })),
    championships: championships.data ?? [],
    rpc,
  });
}
