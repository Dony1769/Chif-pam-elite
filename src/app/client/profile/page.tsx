import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { ProfileExperience } from '@/components/chifpam/profile/ProfileExperience';

export const metadata: Metadata = {
  title: 'Profil',
  description: 'Votre identité, votre progression et vos accès ChifPam.',
};

export const dynamic = 'force-dynamic';

export default async function ClientProfilePage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  return <ProfileExperience />;
}
