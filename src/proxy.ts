import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const CHAMPIONSHIP_PATH = /^\/csfmmph\/championships\/([^/]+)(?:\/history)?$/;
const SLUG_TTL = 60_000;
const slugCache = new Map<string, { expires: number; exists: boolean }>();

// Vérifie l'existence du championnat avant le rendu : une réponse déjà streamée
// ne peut plus porter le code 404 (voir la doc Next « Status Codes »).
async function championshipExists(slug: string): Promise<boolean | null> {
  const cached = slugCache.get(slug);
  if (cached && cached.expires > Date.now()) return cached.exists;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const response = await fetch(
      `${url}/rest/v1/csf_championships?select=slug&slug=eq.${encodeURIComponent(slug)}`,
      { headers: { apikey: key, accept: 'application/json' } },
    );
    if (!response.ok) return null;
    const rows = (await response.json()) as Array<{ slug: string }>;
    const exists = rows.length > 0;
    slugCache.set(slug, { expires: Date.now() + SLUG_TTL, exists });
    return exists;
  } catch {
    return null;
  }
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isAdminRoute = pathname.startsWith('/admin-chif-pam');
  const isAgentRoute = pathname.startsWith('/agent');
  const isCsfRoute = pathname.startsWith('/csfmmph');
  const isClientRoute = pathname.startsWith('/client');
  if (!isAdminRoute && !isAgentRoute && !isCsfRoute && !isClientRoute) return NextResponse.next();
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.next();
  }

  const response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies) => cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();
  // CSFMMPH possède son propre parcours : on rafraîchit la session sans rediriger.
  if (isCsfRoute) {
    const championship = pathname.match(CHAMPIONSHIP_PATH);
    if (championship && (await championshipExists(safeDecode(championship[1]))) === false) {
      return NextResponse.rewrite(new URL('/csfmmph/championnat-introuvable', request.url), { status: 404 });
    }
    return response;
  }
  if (!user) return NextResponse.redirect(new URL('/connexion', request.url));
  if (isClientRoute) return response;

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  const role = profile?.role;
  if (isAdminRoute && role !== 'admin') return NextResponse.redirect(new URL(role === 'agent' ? '/agent/dashboard' : '/client/home', request.url));
  if (isAgentRoute && role !== 'agent') return NextResponse.redirect(new URL(role === 'admin' ? '/admin-chif-pam/dashboard' : '/client/home', request.url));
  return response;
}

export const config = {
  matcher: ['/admin-chif-pam/:path*', '/agent/:path*', '/csfmmph/:path*', '/client/:path*'],
};