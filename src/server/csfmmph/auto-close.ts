import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { csfAdminClient } from './client';
import { awardEditionHonoursForSeason } from './edition-awards';
import { ensureOpenEditionCalendars } from './auto-season';
import { scheduleBallonDorAutomation } from './ballon-dor-kick';

/**
 * Clôture automatique d'une saison dont tous les matchs sont terminés.
 *
 * La session de l'ADM peut suffire quand elle appartient au conseil principal.
 * Sinon, la clôture passe par la clé de service : un ADM de championnat qui
 * valide le dernier résultat ne doit pas laisser le titre en attente. La clôture
 * elle-même reste protégée par `csf_auto_close_if_complete`.
 */
export async function autoCloseSeason(
  seasonId: string,
  client?: SupabaseClient | null,
): Promise<boolean> {
  let closed = false;
  if (client) {
    const { data } = await client.rpc('csf_auto_close_if_complete', { p_season_id: seasonId });
    closed = data === true;
  }

  const admin = csfAdminClient();
  if (!closed && admin) {
    const { data, error } = await admin.rpc('csf_auto_close_if_complete', { p_season_id: seasonId });
    closed = !error && data === true;
  }
  if (!closed) return false;

  await awardEditionHonoursForSeason(seasonId);
  const db = admin ?? client;
  if (db) await ensureOpenEditionCalendars(db);
  scheduleBallonDorAutomation();
  revalidatePath('/csfmmph/records');
  revalidatePath('/csfmmph/hall-of-fame');
  return true;
}
