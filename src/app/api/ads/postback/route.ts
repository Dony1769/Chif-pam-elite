import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/server/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Payload = Record<string, string | undefined>;

async function readPayload(request: NextRequest): Promise<Payload> {
  const fromQuery = Object.fromEntries(request.nextUrl.searchParams.entries()) as Payload;
  if (request.method !== 'POST') return fromQuery;

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fromBody: Payload = {};
    for (const [key, value] of Object.entries(body)) {
      if (value !== null && value !== undefined) fromBody[key] = String(value);
    }
    return { ...fromQuery, ...fromBody };
  }

  const form = await request.formData().catch(() => null);
  if (!form) return fromQuery;
  const fromForm: Payload = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === 'string') fromForm[key] = value;
  }
  return { ...fromQuery, ...fromForm };
}

async function handle(request: NextRequest) {
  const secret = process.env.MONETAG_POSTBACK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'postback_not_configured' }, { status: 503 });
  }

  const payload = await readPayload(request);
  const provided = payload.secret ?? request.headers.get('x-monetag-secret');
  if (!provided || provided !== secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const ymid = payload.ymid ?? payload.subid ?? payload.sub_id;
  if (!ymid) {
    return NextResponse.json({ error: 'missing_ymid' }, { status: 400 });
  }

  const price = payload.estimated_price ? Number(payload.estimated_price) : null;
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.rpc('ad_postback_reward', {
    p_ymid: ymid,
    p_event_type: payload.event_type ?? null,
    p_reward_event_type: payload.reward_event_type ?? null,
    p_estimated_price: Number.isFinite(price) ? price : null,
    p_raw: payload,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, result: data });
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
