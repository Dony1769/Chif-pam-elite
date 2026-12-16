import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { NotificationsExperience } from '@/components/chifpam/notifications/NotificationsExperience';

export const metadata: Metadata = {
  title: 'Notifications',
  description: 'Défis, résultats et récompenses ChifPam en un seul fil.',
};

export const dynamic = 'force-dynamic';

export default async function ClientNotificationsPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  return <NotificationsExperience />;
}
