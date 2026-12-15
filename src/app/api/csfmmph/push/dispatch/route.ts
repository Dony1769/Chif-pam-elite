import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { dispatchCsfPush, pushConfigurationProblem } from '@/server/csfmmph/push';

export const dynamic = 'force-dynamic';

/** Jeton partagé : appel manuel, cron Vercel ou déclenchement applicatif. */
function authorized(request: Request) {
  const expected = process.env.PUSH_API_TOKEN || process.env.CRON_SECRET;
  if (!expected) return false;
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : header;
  if (!token) return false;
  const left = Buffer.from(token);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function run(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 });
  }
  const problem = pushConfigurationProblem();
  if (problem) {
    return NextResponse.json({ error: problem }, { status: 503 });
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
