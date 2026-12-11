import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { csfAdminClient, csfServerClient } from '@/server/csfmmph/client';
import { canManageChampionship, getCsfSession } from '@/server/csfmmph/session';

export const runtime = 'nodejs';

const MAX_SIZE = 2 * 1024 * 1024;
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const BUCKET = 'csf-participation-logos';

type Target = { championshipId: string; seasonId: string; participationId: string };

function redirectBack(request: Request, target: Target | null, kind: 'ok' | 'error', message: string) {
  const url = target
    ? `/csfmmph/admin/championships/${target.championshipId}?season=${target.seasonId}#participant-${target.participationId}`
    : '/csfmmph/admin/championships';
  const destination = new URL(url, request.url);
  destination.searchParams.set(kind, message);
  return NextResponse.redirect(destination, 303);
}

async function resolveTarget(participationId: string): Promise<Target | null> {
  const admin = csfAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from('csf_participations')
    .select('id, season_id, csf_seasons(championship_id)')
    .eq('id', participationId)
    .maybeSingle();
  const season = data?.csf_seasons as { championship_id?: string } | null;
  if (!data?.season_id || !season?.championship_id) return null;
  return { championshipId: season.championship_id, seasonId: String(data.season_id), participationId };
}

function originAllowed(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0].trim();
  try {
    const originHost = new URL(origin).host;
    return originHost === host || originHost.replace(/^www\./, '') === host.replace(/^www\./, '');
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!originAllowed(request)) {
    return redirectBack(request, null, 'error', 'Requête non autorisée.');
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return redirectBack(request, null, 'error', 'Requête invalide.');
  }

  const participationId = String(form.get('participationId') ?? '');
  const intent = String(form.get('intent') ?? 'upload');
  if (!participationId) {
    return redirectBack(request, null, 'error', 'Participation introuvable.');
  }

  const session = await getCsfSession();
  if (!session) {
    return NextResponse.redirect(new URL('/csfmmph/login', request.url), 303);
  }

  const target = await resolveTarget(participationId);
  if (!target || !canManageChampionship(session, target.championshipId)) {
    return redirectBack(request, target, 'error', 'Droits insuffisants pour ce championnat.');
  }

  const supabase = await csfServerClient();

  if (intent === 'remove') {
    const { error } = await supabase.rpc('csf_clear_participation_logo', {
      p_participation_id: participationId,
      p_reason: 'Logo retiré par la direction.',
    });
    return error
      ? redirectBack(request, target, 'error', `Logo non retiré : ${error.message}`)
      : redirectBack(request, target, 'ok', 'Logo retiré.');
  }

  const entry = form.get('file');
  const file = typeof entry === 'object' && entry !== null ? entry : null;
  if (!file || file.size === 0) {
    return redirectBack(request, target, 'error', 'Choisissez une image avant d’envoyer.');
  }
  const extension = MIME_EXT[file.type];
  if (!extension) {
    return redirectBack(request, target, 'error', 'Format non autorisé : JPEG, PNG ou WebP.');
  }
  if (file.size > MAX_SIZE) {
    return redirectBack(request, target, 'error', 'Image trop volumineuse (2 Mo maximum).');
  }

  const admin = csfAdminClient();
  if (!admin) {
    return redirectBack(request, target, 'error', 'Stockage non configuré.');
  }

  const path = `participations/${participationId}/${randomUUID()}.${extension}`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false });
  if (uploadError) {
    return redirectBack(request, target, 'error', `Envoi impossible : ${uploadError.message}`);
  }

  const { error } = await supabase.rpc('csf_attach_participation_logo', {
    p_participation_id: participationId,
    p_storage_path: path,
    p_mime_type: file.type,
    p_byte_size: file.size,
    p_reason: 'Logo de participation mis à jour par la direction.',
  });
  if (error) {
    await admin.storage.from(BUCKET).remove([path]);
    return redirectBack(request, target, 'error', `Logo non enregistré : ${error.message}`);
  }

  return redirectBack(request, target, 'ok', 'Logo enregistré.');
}
