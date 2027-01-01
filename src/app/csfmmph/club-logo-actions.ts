'use server';

import { runAction, stop } from '@/lib/csfmmph/action-result';
import { csfAdminClient } from '@/server/csfmmph/client';
import { syncParticipationClubLogo } from '@/server/csfmmph/club-logo';
import { getCsfSession } from '@/server/csfmmph/session';

/**
 * Rattrape les participations existantes : pour chaque participation active
 * avec club, le logo du club est copié et attaché s'il n'y en a pas déjà un.
 * Idempotent — réservé aux ADM principaux.
 */
export async function syncAllClubLogosAction() {
  return runAction(async () => {
    const session = await getCsfSession();
    if (!session?.isPrincipal) stop('/csfmmph/dashboard', 'error', 'Droits insuffisants.');
    const db = csfAdminClient();
    if (!db) stop('/csfmmph/admin/clubs', 'error', 'Stockage non configuré.');

    const { data } = await db
      .from('csf_participations')
      .select('id')
      .eq('status', 'active')
      .not('club_id', 'is', null);
    const ids = ((data ?? []) as Array<{ id: string }>).map((row) => row.id);

    let attached = 0;
    let unchanged = 0;
    let missing = 0;
    for (const id of ids) {
      const result = await syncParticipationClubLogo(id);
      if (result === 'attached') attached += 1;
      else if (result === 'unchanged') unchanged += 1;
      else missing += 1;
    }
    stop(
      '/csfmmph/admin/clubs',
      'ok',
      `${attached} logo(s) appliqué(s) · ${unchanged} inchangé(s) · ${missing} sans logo.`,
    );
  });
}