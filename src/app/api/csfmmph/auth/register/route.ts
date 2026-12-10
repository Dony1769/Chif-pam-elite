import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isSameOriginRequest } from '@/lib/security';
import { csfAdminClient, csfEnvReady } from '@/server/csfmmph/client';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NICKNAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{2,23}$/;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, message: 'Requête non autorisée.' }, { status: 403 });
  }
  if (!csfEnvReady()) {
    return NextResponse.json({ ok: false, message: 'Plateforme non configurée.' }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const nickname = String(body.nickname ?? '').trim();
  const fullName = String(body.fullName ?? '').trim().slice(0, 80);

  if (!NICKNAME.test(nickname)) {
    return NextResponse.json({ ok: false, message: 'Pseudonyme invalide (3 à 24 caractères).' }, { status: 400 });
  }
  if (!EMAIL.test(email)) {
    return NextResponse.json({ ok: false, message: 'Adresse email invalide.' }, { status: 400 });
  }
  if (password.length < 8 || password.length > 72) {
    return NextResponse.json({ ok: false, message: 'Mot de passe : 8 à 72 caractères.' }, { status: 400 });
  }

  const admin = csfAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: 'Plateforme non configurée.' }, { status: 503 });
  }

  const { data: settings } = await admin
    .from('csf_platform_settings')
    .select('auth_enabled')
    .eq('id', true)
    .maybeSingle();
  if (!settings?.auth_enabled) {
    return NextResponse.json(
      { ok: false, message: 'Les inscriptions CSFMMPH ne sont pas encore ouvertes.' },
      { status: 503 },
    );
  }

  const { data: available, error: availabilityError } = await admin.rpc('csf_nickname_available', {
    p_nickname: nickname,
  });
  if (availabilityError) {
    return NextResponse.json({ ok: false, message: 'Vérification impossible.' }, { status: 503 });
  }
  if (!available) {
    return NextResponse.json({ ok: false, message: 'Ce pseudonyme est déjà utilisé.' }, { status: 409 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const origin = new URL(request.url).origin;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { app: 'csfmmph', nickname, full_name: fullName || null },
      emailRedirectTo: `${origin}/csfmmph/auth/callback`,
    },
  });

  if (error) {
    const already = /already|registered|exists/i.test(error.message);
    return NextResponse.json(
      {
        ok: false,
        message: already
          ? 'Cet email est déjà associé à un compte.'
          : 'Inscription impossible pour le moment.',
      },
      { status: already ? 409 : 400 },
    );
  }

  return NextResponse.json({ ok: true, needsConfirmation: !data.session });
}
