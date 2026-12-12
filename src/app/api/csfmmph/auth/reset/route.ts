import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSameOriginRequest } from '@/lib/security';
import { csfEnvReady } from '@/server/csfmmph/client';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, message: 'Requête non autorisée.' }, { status: 403 });
  }
  if (!csfEnvReady()) {
    return NextResponse.json({ ok: false, message: 'Plateforme non configurée.' }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) {
    return NextResponse.json({ ok: false, message: 'Adresse email invalide.' }, { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const origin = new URL(request.url).origin;
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/csfmmph/auth/callback?next=/csfmmph/mot-de-passe/nouveau`,
  });

  if (error && error.status === 429) {
    return NextResponse.json(
      { ok: false, message: 'Trop de demandes. Réessayez dans quelques minutes.' },
      { status: 429 },
    );
  }

  // Réponse identique que le compte existe ou non, pour ne pas divulguer les adresses.
  return NextResponse.json({ ok: true });
}
