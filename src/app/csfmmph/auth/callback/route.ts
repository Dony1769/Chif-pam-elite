import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

function readCookies(header: string | null) {
  if (!header) return [] as { name: string; value: string }[];
  return header.split('; ').map((pair) => {
    const [name, ...rest] = pair.split('=');
    return { name, value: rest.join('=') };
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = url.searchParams.get('next');
  const destination = requested && requested.startsWith('/csfmmph/') ? requested : '/csfmmph/dashboard';
  const response = NextResponse.redirect(new URL(destination, request.url));

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
    {
      cookies: {
        getAll: () => readCookies(request.headers.get('cookie')),
        setAll: (list) => list.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    },
  );

  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');

  const result = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as 'email' })
      : { error: new Error('Lien incomplet.') };

  if (result.error) {
    return NextResponse.redirect(new URL('/csfmmph/login?error=confirmation', request.url));
  }

  return response;
}
