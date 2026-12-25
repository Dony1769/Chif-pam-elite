'use server';

import { revalidatePath } from 'next/cache';
import { csfServerClient } from '@/server/csfmmph/client';

/** Marque la cérémonie d'une édition comme vue pour le membre connecté. */
export async function markEditionAwardsSeenAction(input: { editionNo: string }) {
  const editionNo = String(input.editionNo ?? '').trim();
  if (!editionNo) return { ok: false, message: 'Cérémonie introuvable.' };

  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_edition_awards_mark_seen', { p_edition_no: editionNo });
  if (error) return { ok: false, message: error.message };

  revalidatePath('/csfmmph');
  return { ok: true, message: '' };
}
