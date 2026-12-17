import { NextResponse } from 'next/server';
import { pushDispatchTokens, pushTokenFromHeader, pushTokenMatches } from '@/lib/csfmmph/push-auth';
import { dispatchCsfPush, pushConfigurationProblem } from '@/server/csfmmph/push';

export const dynamic = 'force-dynamic';

/** Jeton partagé : appel manuel, cron Vercel ou déclenchement applicatif. */
function authorized(request: Request) {
  return pushTokenMatches(pushTokenFromHeader(request.headers.get('authorization')), pushDispatchTokens());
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
