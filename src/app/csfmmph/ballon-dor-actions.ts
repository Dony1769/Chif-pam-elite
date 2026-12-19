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

/** Ouvre une édition : les dix nommés viennent des notes, jamais du formulaire. */
export async function openBallonDorAction(formData: FormData) {
  return runAction(async () => {
    const supabase = await principalClient();
    const days = Math.max(1, Math.min(Number(formData.get('days') ?? 7) || 7, 30));
    const label = String(formData.get('label') ?? '').trim()
      || `Ballon d’Or ${new Date().getFullYear()}`;

    const { candidates, anchorSeasonId } = await loadNominees();
    if (candidates.length < 10) {
      stop(ADMIN_PAGE, 'error', `Dix nommés sont nécessaires : ${candidates.length} player(s) noté(s) pour l’instant.`);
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

    if (ranking.length !== 10) stop(PUBLIC_PAGE, 'error', 'Classez les dix nommés avant de valider.');

    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_cast_ballon_dor_ballot', {
      p_edition_id: editionId,
      p_ranking: ranking,
    });
    if (error) stop(PUBLIC_PAGE, 'error', message(error, 'Vote refusé.'));

    revalidatePath(PUBLIC_PAGE);
    stop(PUBLIC_PAGE, 'ok', 'Bulletin enregistré. Vous pouvez le modifier tant que le vote est ouvert.');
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
