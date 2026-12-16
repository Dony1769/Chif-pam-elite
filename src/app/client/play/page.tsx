import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { LotteryExperience } from '@/components/chifpam/lottery/LotteryExperience';

export const metadata: Metadata = {
  title: 'Loterie',
  description: 'Tirage ChifPam : chiffres visibles, mises et gains validés côté serveur.',
};

export const dynamic = 'force-dynamic';

export default async function ClientPlayPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  return <LotteryExperience />;
}
