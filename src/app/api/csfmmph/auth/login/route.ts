import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isSameOriginRequest } from '@/lib/security';
import { csfAdminClient, csfEnvReady } from '@/server/csfmmph/client';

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
  if (!email || !password) {
    return NextResponse.json({ ok: false, message: 'Identifiants requis.' }, { status: 400 });
  }

  const response = NextResponse.json({ ok: true });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    {
      cookies: {
        getAll: () => request.headers.get('cookie')?.split('; ').map((pair) => {
          const [name, ...rest] = pair.split('=');
          return { name, value: rest.join('=') };
        }) ?? [],
        setAll: (list) => list.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    },
  );

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return NextResponse.json({ ok: false, message: 'Email ou mot de passe incorrect.' }, { status: 401 });
  }

  const admin = csfAdminClient();
  const { data: member } = admin
    ? await admin.from('csf_members').select('id, status').eq('id', data.user.id).maybeSingle()
    : { data: null };

  if (!member) {
    return NextResponse.json(
      { ok: false, message: 'Ce compte n’est pas un compte CSFMMPH.' },
      { status: 403 },
    );
  }
  if (member.status === 'suspended') {
    return NextResponse.json({ ok: false, message: 'Compte suspendu. Contactez la direction.' }, { status: 403 });
  }

  return response;
}
