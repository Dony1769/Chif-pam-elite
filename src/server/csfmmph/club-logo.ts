import { randomUUID } from 'crypto';
import { csfAdminClient } from '@/server/csfmmph/client';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';

const PARTICIPATION_BUCKET = CSF_BUCKETS.participationLogos;
const CLUB_BUCKET = CSF_BUCKETS.clubLogos;

export type ClubLogoSyncResult = 'attached' | 'unchanged' | 'no-logo' | 'error' | 'misconfigured';

type ParticipationRow = {
  id: string;
  club_id: string | null;
  logo_asset_id: string | null;
  season_id: string;
  member_id: string;
};

function extension(path: string): string {
  const match = /\.([a-z0-9]{2,5})$/i.exec(path);
  return match ? match[1].toLowerCase() : 'png';
}

/**
 * Attache automatiquement le logo du club à une participation.
 *
 * Sources, dans l'ordre :
 *  1. le registre `csf_club_logos` (logo déjà importé pour ce club) ;
 *  2. le logo du catalogue (`csf_clubs.logo_path`).
 *
 * Le fichier est copié dans le bucket des logos de participation puis enregistré
 * comme asset (`logo_asset_id`). Un logo déposé à la main (asset sans `club_id`)
 * n'est jamais écrasé ; un logo auto déjà posé pour le même club est conservé.
 * Best-effort : ne lève jamais, renvoie un code pour les actions d'administration.
 */
export async function syncParticipationClubLogo(participationId: string): Promise<ClubLogoSyncResult> {
  const db = csfAdminClient();
  if (!db) return 'misconfigured';

  const { data: part } = await db
    .from('csf_participations')
    .select('id, club_id, logo_asset_id, season_id, member_id')
    .eq('id', participationId)
    .maybeSingle<ParticipationRow>();
  if (!part?.id) return 'error';
  if (!part.club_id) return 'no-logo';

  if (part.logo_asset_id) {
    const { data: existing } = await db
      .from('csf_participation_assets')
      .select('id, club_id')
      .eq('id', part.logo_asset_id)
      .maybeSingle<{ id: string; club_id: string | null }>();
    if (existing?.club_id == null) return 'unchanged';
    if (existing.club_id === part.club_id) return 'unchanged';
  }

  const { data: already } = await db
    .from('csf_participation_assets')
    .select('id')
    .eq('season_id', part.season_id)
    .eq('member_id', part.member_id)
    .eq('club_id', part.club_id)
    .maybeSingle<{ id: string }>();
  if (already?.id) {
    await db.from('csf_participations').update({ logo_asset_id: already.id }).eq('id', participationId);
    return 'attached';
  }

  let sourceBucket: string = PARTICIPATION_BUCKET;
  const { data: registry } = await db
    .from('csf_club_logos')
    .select('storage_path')
    .eq('club_id', part.club_id)
    .maybeSingle<{ storage_path: string }>();
  let sourcePath = registry?.storage_path ?? null;
  if (!sourcePath) {
    const { data: club } = await db
      .from('csf_clubs')
      .select('logo_path')
      .eq('id', part.club_id)
      .maybeSingle<{ logo_path: string | null }>();
    if (club?.logo_path) {
      sourceBucket = CLUB_BUCKET;
      sourcePath = club.logo_path;
    }
  }
  if (!sourcePath) return 'no-logo';

  const target = `participations/${participationId}/club-${randomUUID()}.${extension(sourcePath)}`;
  const copy =
    sourceBucket === PARTICIPATION_BUCKET
      ? await db.storage.from(PARTICIPATION_BUCKET).copy(sourcePath, target)
      : await db.storage.from(CLUB_BUCKET).copy(sourcePath, target, { destinationBucket: PARTICIPATION_BUCKET as string });
  if (copy.error) return 'no-logo';

  const { data: asset } = await db
    .from('csf_participation_assets')
    .insert({
      season_id: part.season_id,
      member_id: part.member_id,
      storage_path: target,
      club_id: part.club_id,
    })
    .select('id')
    .single<{ id: string }>();
  if (!asset?.id) return 'error';

  await db.from('csf_participations').update({ logo_asset_id: asset.id }).eq('id', participationId);
  return 'attached';
}

/** Version tolérante pour les actions serveur : ne bloque jamais le flux. */
export async function syncParticipationClubLogoSilently(participationId: string): Promise<ClubLogoSyncResult> {
  return syncParticipationClubLogo(participationId).catch(() => 'error' as const);
}