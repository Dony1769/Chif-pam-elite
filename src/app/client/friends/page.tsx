import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { FriendsExperience } from '@/components/chifpam/social/FriendsExperience';

export const metadata: Metadata = {
  title: 'Amis',
  description: 'Votre réseau ChifPam : amis, demandes et défis directs.',
};

export const dynamic = 'force-dynamic';

export default async function FriendsPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  return <FriendsExperience />;
}
