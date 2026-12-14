import { NextResponse } from 'next/server';
import { dispatchCsfPush, isPushConfigured } from '@/server/csfmmph/push';

export const dynamic = 'force-dynamic';

/** Jeton partagé : appel manuel, cron Vercel ou déclenchement applicatif. */
function authorized(request: Request) {
  const expected = process.env.PUSH_API_TOKEN || process.env.CRON_SECRET;
  if (!expected) return false;
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : header;
  return token.length > 0 && token === expected;
}

async function run(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }
  if (!isPushConfigured()) {
    return NextResponse.json({ error: 'Configuration push incomplète.' }, { status: 503 });
  }
  const report = await dispatchCsfPush();
  return NextResponse.json(report);
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
