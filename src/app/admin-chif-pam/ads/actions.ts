'use server';

import { revalidatePath } from 'next/cache';
import { requireAdminSession } from '@/server/admin/auth';
import { getSupabaseAdminClient } from '@/server/supabase/admin';

export async function setAdCampaignAction(
  key: string,
  active: boolean,
  rewardCp: number
): Promise<{ success: boolean; message: string }> {
  const session = await requireAdminSession();
  if (!session.ok) return { success: false, message: session.message };

  const cleanKey = (key || '').trim();
  if (!['monetag-direct', 'monetag-rewarded'].includes(cleanKey)) {
    return { success: false, message: 'Campagne inconnue.' };
  }
  const reward = Math.max(0, Math.min(3, Math.trunc(rewardCp)));
  if (!Number.isFinite(reward)) {
    return { success: false, message: 'Récompense invalide.' };
  }

  const { data, error } = await getSupabaseAdminClient().rpc('chifpam_admin_set_ad_campaign', {
    p_key: cleanKey,
    p_active: active,
    p_reward_cp: reward,
  });
  if (error) return { success: false, message: error.message };

  revalidatePath('/admin-chif-pam/ads');
  revalidatePath('/client/sponsors');
  const result = data as { active?: boolean; reward_cp?: number } | null;
  return {
    success: true,
    message: result?.active ? 'Campagne activée.' : 'Campagne désactivée.',
  };
}
