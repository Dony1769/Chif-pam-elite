import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { getSupabaseAdminClient } from '@/server/supabase/admin';
import { AdCampaignsAdmin, type AdCampaign } from '@/components/chifpam/admin/AdCampaignsAdmin';

export const metadata: Metadata = {
  title: 'Publicités',
  description: 'Contrôle des campagnes Monetag et des récompenses publicitaires.',
};

export const dynamic = 'force-dynamic';

export default async function AdminAdsPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role !== 'admin') redirect('/client/home');

  const { data } = await getSupabaseAdminClient()
    .from('ad_campaigns')
    .select('campaign_key, kind, name, url, reward_cp, active, cooldown_seconds, daily_limit')
    .order('campaign_key');

  return <AdCampaignsAdmin campaigns={(data ?? []) as AdCampaign[]} />;
}
