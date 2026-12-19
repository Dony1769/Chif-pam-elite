'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { runAction, stop } from '@/lib/csfmmph/action-result';
import { csfServerClient } from '@/server/csfmmph/client';
import { getCsfSession } from '@/server/csfmmph/session';
import { loadNominees } from '@/server/csfmmph/ballon-dor';

const PUBLIC_PAGE = '/csfmmph/ballon-dor';
const ADMIN_PAGE = '/csfmmph/admin/ballon-dor';

function message(error: unknown, fallback: string) {
  const text = error instanceof Error ? error.message : '';
  const clean = text.replace(/^CSFMMPH:\s*/i, '');
  if (/could not find (the )?function|function .* does not exist/i.test(clean)) {
    return 'Base de données en retard : la migration du Ballon d’Or n’est pas appliquée.';
  }
  return clean || fallback;
}

async function principalClient() {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  return csfServerClient();
}

/** Ouvre une édition : les vingt nommés viennent des notes, jamais du formulaire. */
export async function openBallonDorAction(formData: FormData) {
  return runAction(async () => {
    const supabase = await principalClient();
    const days = Math.max(1, Math.min(Number(formData.get('days') ?? 7) || 7, 30));
    const label = String(formData.get('label') ?? '').trim()
      || `Ballon d’Or ${new Date().getFullYear()}`;

    const { candidates, anchorSeasonId } = await loadNominees();
    if (candidates.length < 3) {
      stop(ADMIN_PAGE, 'error', `Trois nommés sont nécessaires : ${candidates.length} player(s) noté(s) pour l’instant.`);
    }

    const payload = candidates.map((candidate, index) => ({
      memberId: candidate.memberId,
      rank: index + 1,
      rating: Number(candidate.summary.average.toFixed(2)),
      matches: candidate.summary.matches,
      coverage: Number(candidate.summary.coverage.toFixed(3)),
    }));

    const { error } = await supabase.rpc('csf_open_ballon_dor', {
      p_label: label,
      p_candidates: payload,
      p_anchor_season_id: anchorSeasonId,
      p_days: days,
    });
    if (error) stop(ADMIN_PAGE, 'error', message(error, 'Ouverture impossible.'));

    revalidatePath(PUBLIC_PAGE);
    revalidatePath(ADMIN_PAGE);
    stop(ADMIN_PAGE, 'ok', `Vote ouvert : ${label}, ${days} jour(s).`);
  });
}

export async function castBallotAction(formData: FormData) {
  return runAction(async () => {
    const session = await getCsfSession();
    if (!session?.member) redirect(`/csfmmph/login?next=${encodeURIComponent(PUBLIC_PAGE)}`);

    const editionId = String(formData.get('editionId') ?? '');
    const ranking = String(formData.get('ranking') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);

    if (ranking.length !== 3) stop(PUBLIC_PAGE, 'error', 'Classez vos trois favoris avant de valider.');

    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_cast_ballon_dor_ballot', {
      p_edition_id: editionId,
      p_ranking: ranking,
    });
    if (error) stop(PUBLIC_PAGE, 'error', message(error, 'Vote refusé.'));

    revalidatePath(PUBLIC_PAGE);
    revalidatePath('/csfmmph', 'layout');
    stop(PUBLIC_PAGE, 'ok', 'Bulletin enregistré : vos trois favoris sont comptés.');
  });
}

export async function closeBallonDorAction(formData: FormData) {
  return runAction(async () => {
    const supabase = await principalClient();
    const editionId = String(formData.get('editionId') ?? '');
    const { error } = await supabase.rpc('csf_close_ballon_dor', { p_edition_id: editionId });
    if (error) stop(ADMIN_PAGE, 'error', message(error, 'Clôture impossible.'));

    revalidatePath(PUBLIC_PAGE);
    revalidatePath(ADMIN_PAGE);
    stop(ADMIN_PAGE, 'ok', 'Vote clos : le dépouillement est ouvert.');
  });
}

/** Clôt le vote des players : le tour des ADM s'ouvre. */
export async function closePlayersAction(formData: FormData) {
  return runAction(async () => {
    const supabase = await principalClient();
    const editionId = String(formData.get('editionId') ?? '');
    const days = Math.max(1, Math.min(Number(formData.get('adminDays') ?? 3) || 3, 14));
    const { error } = await supabase.rpc('csf_ballon_dor_close_players', {
      p_edition_id: editionId,
      p_admin_days: days,
    });
    if (error) stop(ADMIN_PAGE, 'error', message(error, 'Clôture impossible.'));

    revalidatePath(PUBLIC_PAGE);
    revalidatePath(ADMIN_PAGE);
    revalidatePath('/csfmmph', 'layout');
    stop(ADMIN_PAGE, 'ok', `Vote des players clos : les ADM votent ${days} jour(s).`);
  });
}

/** Clôt le vote des ADM : le dépouillement devient possible. */
export async function closeAdminsAction(formData: FormData) {
  return runAction(async () => {
    const supabase = await principalClient();
    const editionId = String(formData.get('editionId') ?? '');
    const { error } = await supabase.rpc('csf_ballon_dor_close_admins', { p_edition_id: editionId });
    if (error) stop(ADMIN_PAGE, 'error', message(error, 'Clôture impossible.'));

    revalidatePath(PUBLIC_PAGE);
    revalidatePath(ADMIN_PAGE);
    revalidatePath('/csfmmph', 'layout');
    stop(ADMIN_PAGE, 'ok', 'Vote des ADM clos : le dépouillement est ouvert.');
  });
}

/** Bulletin déposé depuis la superposition : mêmes règles, même RPC. */
export async function castSpotlightBallotAction(input: { editionId: string; ranking: string[] }) {
  return runAction(async () => {
    const session = await getCsfSession();
    if (!session?.member) redirect(`/csfmmph/login?next=${encodeURIComponent('/csfmmph')}`);

    const ranking = input.ranking.filter(Boolean).slice(0, 3);
    if (ranking.length !== 3) stop(PUBLIC_PAGE, 'error', 'Classez vos trois favoris avant de valider.');

    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_cast_ballon_dor_ballot', {
      p_edition_id: input.editionId,
      p_ranking: ranking,
    });
    if (error) stop(PUBLIC_PAGE, 'error', message(error, 'Vote refusé.'));

    revalidatePath(PUBLIC_PAGE);
    revalidatePath('/csfmmph', 'layout');
    stop(PUBLIC_PAGE, 'ok', 'Vote enregistré. Merci !');
  });
}

/** Le player choisit de ne pas voter : c'est un choix, il est conservé. */
export async function abstainSpotlightAction(input: { editionId: string }) {
  return runAction(async () => {
    const session = await getCsfSession();
    if (!session?.member) redirect(`/csfmmph/login?next=${encodeURIComponent('/csfmmph')}`);

    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_ballon_dor_abstain', { p_edition_id: input.editionId });
    if (error) stop(PUBLIC_PAGE, 'error', message(error, 'Abstention non enregistrée.'));

    revalidatePath('/csfmmph', 'layout');
    stop(PUBLIC_PAGE, 'ok', 'Abstention enregistrée : l’annonce ne reviendra plus.');
  });
}

/** La révélation a été vue : elle ne se rejoue plus. */
export async function markRevealSeenAction(input: { editionId: string }) {
  return runAction(async () => {
    const session = await getCsfSession();
    if (!session?.member) return;

    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_ballon_dor_mark_reveal', { p_edition_id: input.editionId });
    if (error) return;

    revalidatePath('/csfmmph', 'layout');
  });
}

export async function publishBallonDorAction(formData: FormData) {
  return runAction(async () => {
    const supabase = await principalClient();
    const editionId = String(formData.get('editionId') ?? '');
    const { data, error } = await supabase.rpc('csf_publish_ballon_dor', { p_edition_id: editionId });
    if (error) stop(ADMIN_PAGE, 'error', message(error, 'Publication impossible.'));

    revalidatePath(PUBLIC_PAGE);
    revalidatePath(ADMIN_PAGE);
    revalidatePath('/csfmmph/hall-of-fame');
    stop(ADMIN_PAGE, 'ok', data ? 'Ballon d’Or publié.' : 'Publication enregistrée.');
  });
}
