import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { RewardsExperience } from '@/components/chifpam/rewards/RewardsExperience';

export const metadata: Metadata = {
  title: 'Récompenses',
  description: 'Bonus quotidiens, série et progression ChifPam.',
};

export const dynamic = 'force-dynamic';

export default async function ClientRewardsPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  return <RewardsExperience />;
}
