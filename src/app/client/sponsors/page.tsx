import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import {
  SponsorCenter,
  type AdBudget,
  type AdCampaign,
  type AdConsent,
  type AdHistoryRow,
  type AdMission,
} from '@/components/chifpam/ads/SponsorCenter';

export const metadata: Metadata = {
  title: 'Centre sponsors',
  description: 'Offres sponsorisées volontaires, missions vérifiées et récompenses CP plafonnées.',
};

export const dynamic = 'force-dynamic';

export default async function SponsorsPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');

  const [campaignsResult, consentResult, missionsResult, historyResult, budgetResult] = await Promise.all([
    supabase
      .from('ad_campaigns')
      .select('campaign_key, name, kind, reward_cp, daily_limit, cooldown_seconds, active, placement, notes')
      .eq('active', true),
    supabase.rpc('ad_get_consent'),
    supabase.rpc('sponsor_missions_list'),
    supabase.rpc('ad_session_history', { p_limit: 20 }),
    supabase.rpc('cp_budget_public'),
  ]);

  const campaigns = (campaignsResult.data ?? []) as AdCampaign[];
  const consent = (consentResult.data ?? { popunder: false, personalized: false, updated_at: null }) as AdConsent;
  const missions = (missionsResult.data ?? []) as AdMission[];
  const history = (historyResult.data ?? []) as AdHistoryRow[];
  const budget = (budgetResult.data ?? { funded_cp: 0, spent_cp: 0, remaining_cp: 0, updated_at: null }) as AdBudget;

  return (
    <SponsorCenter
      campaigns={campaigns}
      consent={consent}
      missions={missions}
      history={history}
      budget={budget}
    />
  );
}
