import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { ArcadeExperience } from '@/components/chifpam/arcade/ArcadeExperience';

export const metadata: Metadata = {
  title: 'Arcade',
  description: 'Tous les jeux ChifPam : crash, plinko, mines, quiz, biométrie, laser, glass et UNO.',
};

export const dynamic = 'force-dynamic';

export default async function ArcadePage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');

  const { data: profile } = await supabase
    .from('profiles')
    .select('jetons_cp, level')
    .eq('id', user.id)
    .maybeSingle();

  return <ArcadeExperience jetonsCp={profile?.jetons_cp ?? 0} level={profile?.level ?? 1} />;
}
