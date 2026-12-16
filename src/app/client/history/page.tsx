import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { HistoryExperience } from '@/components/chifpam/history/HistoryExperience';

export const metadata: Metadata = {
  title: 'Journal',
  description: 'Historique HTG et CP de votre compte ChifPam.',
};

export const dynamic = 'force-dynamic';

export default async function ClientHistoryPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  return <HistoryExperience />;
}
