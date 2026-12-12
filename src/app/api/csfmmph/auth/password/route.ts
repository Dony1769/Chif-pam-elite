import { NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/security';
import { csfEnvReady, csfServerClient } from '@/server/csfmmph/client';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, message: 'Requête non autorisée.' }, { status: 403 });
  }
  if (!csfEnvReady()) {
    return NextResponse.json({ ok: false, message: 'Plateforme non configurée.' }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const password = String(body.password ?? '');
  if (password.length < 8 || password.length > 72) {
    return NextResponse.json({ ok: false, message: 'Mot de passe : 8 à 72 caractères.' }, { status: 400 });
  }

  const supabase = await csfServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json(
      { ok: false, message: 'Session expirée. Reconnectez-vous pour changer le mot de passe.' },
      { status: 401 },
    );
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return NextResponse.json(
      { ok: false, message: 'Mot de passe refusé. Choisissez un mot de passe plus robuste.' },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true });
}
