import { NextResponse } from 'next/server';

export function GET() {
  return NextResponse.json({
    name: 'CSFMMPH public API',
    version: '1',
    endpoints: [
      '/api/csfmmph/public/championships',
      '/api/csfmmph/public/championships/[slug]',
      '/api/csfmmph/public/players/[code]',
      '/api/csfmmph/public/records',
    ],
  }, {
    headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
  });
}
