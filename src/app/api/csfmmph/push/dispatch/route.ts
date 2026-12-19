import { NextResponse } from 'next/server';
import { pushDispatchTokens, pushTokenFromHeader, pushTokenMatches } from '@/lib/csfmmph/push-auth';
import { runBallonDorAutomation } from '@/server/csfmmph/ballon-dor';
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
  // Le cron quotidien fait aussi avancer le Ballon d'Or : clôture des votes
  // échus, dépouillement, publication et ouverture de l'édition suivante.
  const ballonDor = await runBallonDorAutomation().catch((error: Error) => ({ skipped: error.message }));
  const report = await dispatchCsfPush();
  return NextResponse.json({ ...report, ballonDor });
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
