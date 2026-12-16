import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import {
  HomeView,
  type ArenaRow,
  type HomeChallenge,
  type HomeMission,
  type HomeNotification,
  type HomeProfile,
  type IncomingChallenge,
  type OpenMatch,
  type HomeBudget,
} from '@/components/chifpam/home/HomeView';

export const metadata: Metadata = {
  title: 'Accueil',
  description: 'Votre tableau de bord ChifPam : jeux, arène, défis et portefeuille.',
};

export const dynamic = 'force-dynamic';

export default async function ClientHomePage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');

  const [
    profileResult,
    notificationsResult,
    challengesResult,
    leaderboardResult,
    openMatchesResult,
    missionsResult,
    challengesIncomingResult,
    budgetResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, username, avatar_url, jetons_cp, balance, level, xp, login_streak, last_reward_claim, vip_status, vip_expiry')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('notifications')
      .select('id, title, content, type, created_at, is_read')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('challenges')
      .select('id, title, description, game_type, entry_fee_cp_base, prize_pool_cp, ends_at')
      .eq('is_active', true)
      .order('ends_at', { ascending: true })
      .limit(3),
    supabase.rpc('arena_leaderboard', { p_limit: 6 }),
    supabase.rpc('arena_open_matches', { p_limit: 4 }),
    supabase.rpc('sponsor_missions_list'),
    supabase
      .from('arena_challenges')
      .select('id, challenger_id, mode, stake_cp, created_at')
      .eq('opponent_id', user.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(3),
    supabase.rpc('cp_budget_public'),
  ]);

  const profile: HomeProfile = profileResult.data
    ? (profileResult.data as HomeProfile)
    : {
        id: user.id,
        username: user.email?.split('@')[0] ?? 'Player',
        avatar_url: null,
        jetons_cp: 0,
        balance: 0,
        level: 1,
        xp: 0,
        login_streak: 0,
        last_reward_claim: null,
        vip_status: null,
        vip_expiry: null,
      };

  const incomingRows = (challengesIncomingResult.data ?? []) as Array<{
    id: string;
    challenger_id: string;
    mode: string;
    stake_cp: number;
    created_at: string;
  }>;

  const challengerIds = [...new Set(incomingRows.map((row) => row.challenger_id))];
  const challengerNames = new Map<string, string>();
  if (challengerIds.length > 0) {
    const { data: challengers } = await supabase
      .from('profiles')
      .select('id, username')
      .in('id', challengerIds);
    for (const challenger of challengers ?? []) {
      challengerNames.set(challenger.id, challenger.username ?? 'Player');
    }
  }

  const incoming: IncomingChallenge[] = incomingRows.map((row) => ({
    id: row.id,
    challenger_id: row.challenger_id,
    challenger: challengerNames.get(row.challenger_id) ?? null,
    mode: row.mode,
    stake_cp: row.stake_cp,
    created_at: row.created_at,
  }));

  return (
    <HomeView
      profile={profile}
      challenges={(challengesResult.data ?? []) as HomeChallenge[]}
      notifications={(notificationsResult.data ?? []) as HomeNotification[]}
      leaderboard={(leaderboardResult.data ?? []) as ArenaRow[]}
      openMatches={(openMatchesResult.data ?? []) as OpenMatch[]}
      incoming={incoming}
      missions={(missionsResult.data ?? []) as HomeMission[]}
      budget={(budgetResult.data ?? { funded_cp: 0, spent_cp: 0, remaining_cp: 0, updated_at: null }) as HomeBudget}
    />
  );
}
