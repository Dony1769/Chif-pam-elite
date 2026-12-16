import { supabase } from './supabase';

export type ArcadeMissionKey = 'play_3' | 'win_2' | 'explore_3' | 'high_250';

export type ArcadeMission = {
  key: ArcadeMissionKey;
  title: string;
  target: number;
  progress: number;
  reward_xp: number;
  claimed: boolean;
};

export type ArcadeMeta = {
  day: string;
  streak: number;
  best_streak: number;
  week_circuit: number;
  missions: ArcadeMission[];
};

export type ArcadeLeaderboardRow = {
  rank: number;
  username: string;
  avatar_url: string | null;
  level: number;
  circuit_points: number;
  rounds: number;
  wins: number;
  net_cp: number;
};

export async function loadArcadeMeta(): Promise<ArcadeMeta> {
  const { data, error } = await supabase.rpc('cp_arcade_mission_status');
  if (error) throw new Error(error.message);
  return data as ArcadeMeta;
}

export async function claimArcadeMission(key: ArcadeMissionKey) {
  const { data, error } = await supabase.rpc('cp_arcade_claim_mission', { p_key: key });
  if (error) throw new Error(error.message);
  return data as { ok: boolean; xp_awarded: number; streak: number; level: number; leveled_up: boolean };
}

export async function loadArcadeLeaderboard(limit = 8): Promise<ArcadeLeaderboardRow[]> {
  const { data, error } = await supabase.rpc('cp_arcade_leaderboard', { p_limit: limit });
  if (error) throw new Error(error.message);
  return (data ?? []) as ArcadeLeaderboardRow[];
}
