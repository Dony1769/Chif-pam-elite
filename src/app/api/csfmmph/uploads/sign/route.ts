import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/security';
import { csfAdminClient } from '@/server/csfmmph/client';
import { canManageChampionship, getCsfSession } from '@/server/csfmmph/session';

const MAX_SIZE = 2 * 1024 * 1024;
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const BUCKETS = new Set([
  'csf-avatars',
  'csf-participation-logos',
  'csf-championship-logos',
  'csf-trophy-assets',
  'csf-news-images',
  'csf-club-logos',
]);

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ ok: false, message: 'Requête non autorisée.' }, { status: 403 });
  }

  const session = await getCsfSession();
  if (!session) {
    return NextResponse.json({ ok: false, message: 'Session requise.' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const bucket = String(body.bucket ?? '');
  const contentType = String(body.contentType ?? '');
  const size = Number(body.size ?? 0);
  const participationId = body.participationId ? String(body.participationId) : null;

  if (!BUCKETS.has(bucket)) {
    return NextResponse.json({ ok: false, message: 'Destination inconnue.' }, { status: 400 });
  }
  const extension = MIME_EXT[contentType];
  if (!extension) {
    return NextResponse.json({ ok: false, message: 'Format image non autorisé.' }, { status: 400 });
  }
  if (!Number.isFinite(size) || size <= 0 || size > MAX_SIZE) {
    return NextResponse.json({ ok: false, message: 'Image trop volumineuse (2 Mo maximum).' }, { status: 400 });
  }

  const admin = csfAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: 'Stockage non configuré.' }, { status: 503 });
  }

  let path: string;

  if (bucket === 'csf-avatars') {
    path = `avatars/${session.userId}/${randomUUID()}.${extension}`;
  } else if (bucket === 'csf-participation-logos') {
    if (!participationId) {
      return NextResponse.json({ ok: false, message: 'Participation requise.' }, { status: 400 });
    }
    const { data: participation } = await admin
      .from('csf_participations')
      .select('season_id, csf_seasons!csf_participations_season_id_fkey(championship_id)')
      .eq('id', participationId)
      .maybeSingle();

    const season = participation?.csf_seasons as { championship_id?: string } | null;
    if (!season?.championship_id || !canManageChampionship(session, season.championship_id)) {
      return NextResponse.json({ ok: false, message: 'Droits insuffisants.' }, { status: 403 });
    }
    path = `participations/${participationId}/${randomUUID()}.${extension}`;
  } else {
    if (!session.isStaff) {
      return NextResponse.json({ ok: false, message: 'Droits insuffisants.' }, { status: 403 });
    }
    path = `${bucket}/${randomUUID()}.${extension}`;
  }

  const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) {
    return NextResponse.json({ ok: false, message: 'Préparation de l’envoi impossible.' }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    bucket,
    path,
    token: data.token,
    signedUrl: data.signedUrl,
  });
}
