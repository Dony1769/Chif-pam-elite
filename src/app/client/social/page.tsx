import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { SocialExperience } from '@/components/chifpam/social/SocialExperience';

export const metadata: Metadata = {
  title: 'Communauté',
  description: 'Équipes, clubs et défis de la communauté ChifPam.',
};

export const dynamic = 'force-dynamic';

type Team = {
  id: string;
  name: string;
  slug: string;
  color: string;
  owner_id: string;
  members: Array<{ user_id: string; username: string; role: string }>;
};

type Player = {
  user_id: string;
  username: string | null;
  level: number;
  points: number;
  wins: number;
};

export default async function SocialPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');

  const [teamResult, leaderResult] = await Promise.all([
    supabase.rpc('arena_team_list'),
    supabase.rpc('arena_leaderboard', { p_limit: 20 }),
  ]);

  return (
    <SocialExperience
      userId={user.id}
      teams={(teamResult.data ?? []) as Team[]}
      players={(leaderResult.data ?? []) as Player[]}
    />
  );
}
