export type CsfMemberStatus = 'active' | 'suspended' | 'retired';

export type CsfMember = {
  id: string;
  community_code: string;
  nickname: string;
  nickname_normalized: string;
  full_name: string | null;
  bio: string | null;
  avatar_path: string | null;
  status: CsfMemberStatus;
  joined_at: string;
  updated_at: string;
};

export type CsfChampionship = {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  description: string | null;
  logo_path: string | null;
  status: 'upcoming' | 'registration_open' | 'running' | 'suspended' | 'completed' | 'archived';
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CsfSeason = {
  id: string;
  championship_id: string;
  label: string;
  format_version_id: string | null;
  settings_snapshot: Record<string, unknown>;
  status: 'draft' | 'registration' | 'scheduled' | 'running' | 'suspended' | 'completed' | 'archived';
  start_date: string | null;
  end_date: string | null;
  participant_count: number;
  match_count: number;
  champion_participation_id: string | null;
  runner_up_participation_id: string | null;
  third_place_participation_id: string | null;
  closed_at: string | null;
  archived_at: string | null;
  created_at: string;
};

export type CsfParticipation = {
  id: string;
  season_id: string;
  member_id: string;
  display_name: string | null;
  logo_asset_id: string | null;
  seed: number | null;
  status: 'active' | 'withdrawn' | 'disqualified';
  joined_at: string;
};

export type CsfStandingRow = {
  position: number;
  participation_id: string;
  member_id: string;
  nickname: string;
  community_code: string;
  display_name: string | null;
  logo_path: string | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goals_for: number;
  goals_against: number;
  goal_diff: number;
  points: number;
  h2h_points: number;
};

export type FixtureDraft = {
  stage: 'league' | 'group' | 'knockout';
  round_label: string;
  matchday: number | null;
  group_name: string | null;
  bracket_slot: number | null;
  leg: number;
  home_participation_id: string | null;
  away_participation_id: string | null;
};

export type CsfMatchStatus =
  | 'scheduled' | 'pending' | 'live' | 'submitted' | 'validated'
  | 'disputed' | 'postponed' | 'forfeit' | 'cancelled';

export type CsfMatch = {
  id: string;
  season_id: string;
  stage: 'league' | 'group' | 'knockout' | 'placement';
  round_label: string | null;
  matchday: number | null;
  group_name: string | null;
  bracket_slot: number | null;
  leg: number;
  home_participation_id: string | null;
  away_participation_id: string | null;
  scheduled_at: string | null;
  updated_at: string;
  status: CsfMatchStatus;
  winner_participation_id: string | null;
};

export type CsfRole = 'principal' | 'council' | 'championship';

export type CsfAdminAssignment = {
  id: string;
  member_id: string;
  role: CsfRole;
  championship_id: string | null;
  granted_by: string | null;
  granted_at: string;
  revoked_at: string | null;
  note: string | null;
};

export type CsfTrophy = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string;
  image_path: string | null;
};

export type CsfTrophyAward = {
  id: string;
  trophy_id: string;
  season_id: string;
  participation_id: string | null;
  member_id: string;
  awarded_at: string;
  note: string | null;
};

export type CsfRecord = {
  id: string;
  code: string;
  label: string;
  holder_member_id: string | null;
  value: number;
  unit: string | null;
  season_id: string | null;
  match_id: string | null;
  data: Record<string, unknown>;
  computed_at: string;
};

export type CsfSeasonArchive = {
  season_id: string;
  payload: Record<string, unknown>;
  content_hash: string;
  frozen_at: string;
};
