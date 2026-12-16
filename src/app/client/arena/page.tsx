import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { ArenaExperience } from '@/components/chifpam/arena/ArenaExperience';

export const metadata: Metadata = {
  title: 'Arène multijoueur',
  description: 'Duels 1v1, triangles et équipes : défiez la communauté ChifPam sur des quiz réglés côté serveur.',
};

export const dynamic = 'force-dynamic';

export default async function ArenaPage({
  searchParams,
}: {
  searchParams: Promise<{ match?: string; challenge?: string }>;
}) {
  const params = await searchParams;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');

  return (
    <ArenaExperience
      userId={user.id}
      initialMatchId={params.match}
      initialChallengeId={params.challenge}
    />
  );
}
