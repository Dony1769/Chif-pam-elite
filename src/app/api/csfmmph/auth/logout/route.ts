import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isSameOriginRequest } from '@/lib/security';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false }, { status: 403 });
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
  await supabase.auth.signOut();
  return response;
}
