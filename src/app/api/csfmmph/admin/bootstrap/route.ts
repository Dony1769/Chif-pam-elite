import { NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/security';
import { claimPrincipal, provisionPrincipal } from '@/server/csfmmph/bootstrap';
import { csfAdminClient, csfEnvReady } from '@/server/csfmmph/client';
import { getCsfSession } from '@/server/csfmmph/session';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, message: 'Requête non autorisée.' }, { status: 403 });
  }
  if (!csfEnvReady()) {
    return NextResponse.json({ ok: false, message: 'Plateforme non configurée.' }, { status: 503 });
  }
  const admin = csfAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: 'Provisionnement non configuré.' }, { status: 503 });
  }
  const session = await getCsfSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Connexion requise.' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action ?? '');
  try {
    if (action === 'claim') {
      const assignmentId = await claimPrincipal(admin, session);
      return NextResponse.json({ ok: true, assignmentId });
    }
    if (action === 'provision') {
      const result = await provisionPrincipal(admin, session, {
        email: String(body.email ?? ''),
        nickname: String(body.nickname ?? ''),
        password: String(body.password ?? ''),
        fullName: body.fullName ? String(body.fullName) : null,
      });
      return NextResponse.json({ ok: true, ...result });
    }
    return NextResponse.json({ ok: false, message: 'Action inconnue.' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : 'Opération impossible.' },
      { status: 400 },
    );
  }
}
