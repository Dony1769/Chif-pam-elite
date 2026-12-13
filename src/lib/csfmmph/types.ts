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

export type CsfChampionshipKind = 'league' | 'cup' | 'special';

export type CsfChampionship = {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  description: string | null;
  logo_path: string | null;
  kind: CsfChampionshipKind;
  category: 'main' | 'special' | 'world';
  tier: number | null;
  is_permanent: boolean;
  sort_order: number;
  rules: Record<string, unknown>;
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
  status: 'draft' | 'registration' | 'scheduled' | 'running' | 'ready_to_close' | 'suspended' | 'completed' | 'archived';
  start_date: string | null;
  end_date: string | null;
  participant_count: number;
  match_count: number;
  phase_count: number;
  edition_no: string | null;
  final_ranking_ready: boolean;
  ready_to_close_at: string | null;
  champion_participation_id: string | null;
  runner_up_participation_id: string | null;
  third_place_participation_id: string | null;
  closed_at: string | null;
  archived_at: string | null;
  created_at: string;
};

export type CsfClub = {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  country: string | null;
  league_name: string | null;
  logo_path: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  external_ref: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type CsfSeasonRegistrationSettings = {
  season_id: string;
  min_participants: number;
  max_participants: number | null;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  waitlist_enabled: boolean;
  team_selection_enabled: boolean;
  allow_duplicate_clubs: boolean;
  auto_accept_applications: boolean;
  requires_approval: boolean;
  notes: string | null;
};

export type CsfApplicationStatus = 'pending' | 'accepted' | 'rejected' | 'waitlisted' | 'withdrawn' | 'expired';

export type CsfSeasonApplication = {
  id: string;
  season_id: string;
  member_id: string;
  club_id: string | null;
  status: CsfApplicationStatus;
  priority: number;
  message: string | null;
  decision_reason: string | null;
  decided_by: string | null;
  decided_at: string | null;
  waitlist_position: number | null;
  created_at: string;
  updated_at: string;
  csf_members?: { nickname?: string; community_code?: string } | null;
  csf_clubs?: { name?: string; logo_path?: string | null } | null;
  csf_seasons?: { label?: string; championship_id?: string } | null;
};

export type CsfPhaseType = 'league' | 'group' | 'knockout' | 'playoff' | 'placement';

export type CsfSeasonPhase = {
  id: string;
  season_id: string;
  ordinal: number;
  code: string;
  name: string;
  phase_type: CsfPhaseType;
  settings: Record<string, unknown>;
  status: 'pending' | 'ready' | 'running' | 'complete' | 'cancelled';
  auto_advance: boolean;
  source_phase_id: string | null;
  ready_at: string | null;
  completed_at: string | null;
};

export type CsfPhaseGroup = {
  id: string;
  phase_id: string;
  code: string;
  name: string;
  ordinal: number;
  settings: Record<string, unknown>;
};

export type CsfPhaseEntry = {
  id: string;
  phase_id: string;
  participation_id: string;
  group_id: string | null;
  seed: number | null;
  entry_type: 'direct' | 'qualified' | 'bye' | 'playoff' | 'replacement';
  source_phase_id: string | null;
  source_position: number | null;
  status: 'active' | 'withdrawn' | 'disqualified';
};

export type CsfTie = {
  id: string;
  phase_id: string;
  round_no: number;
  bracket_slot: number;
  home_participation_id: string | null;
  away_participation_id: string | null;
  aggregate_home: number;
  aggregate_away: number;
  winner_participation_id: string | null;
  status: 'pending' | 'running' | 'complete' | 'cancelled';
  settings: Record<string, unknown>;
};

export type CsfFinalRankingRow = {
  season_id: string;
  participation_id: string;
  position: number;
  group_name: string | null;
  phase_reached: string | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goals_for: number;
  goals_against: number;
  points: number;
  is_champion: boolean;
};

export type CsfQualificationRule = {
  id: string;
  source_championship_id: string;
  position_from: number;
  position_to: number;
  qualification_type: 'direct' | 'playoff' | 'other';
  target_championship_id: string;
  target_phase_code: string | null;
  priority: number;
  active: boolean;
  notes: string | null;
};

export type CsfQualification = {
  id: string;
  member_id: string;
  source_participation_id: string;
  source_season_id: string;
  source_championship_id: string;
  final_position: number;
  rule_id: string | null;
  rule_snapshot: Record<string, unknown>;
  qualification_type: 'direct' | 'playoff' | 'other';
  target_championship_id: string;
  target_season_id: string | null;
  target_phase_id: string | null;
  status: 'pending' | 'placed' | 'waitlisted' | 'withdrawn' | 'rejected' | 'expired';
  placed_at: string | null;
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
  club_id: string | null;
  club_name_snapshot: string | null;
  club_short_name_snapshot: string | null;
  club_logo_path_snapshot: string | null;
  club_primary_color: string | null;
  club_secondary_color: string | null;
  application_id: string | null;
  entry_source: 'admin' | 'application' | 'qualification_direct' | 'qualification_playoff' | 'replacement';
};

export type CsfStandingRow = {
  position: number;
  participation_id: string;
  member_id: string;
  nickname: string;
  community_code: string;
  display_name: string | null;
  logo_path: string | null;
  club_name?: string | null;
  group_id?: string | null;
  group_name?: string | null;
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

export type CsfPhaseStandingRow = CsfStandingRow & {
  group_id: string | null;
  group_name: string | null;
  club_name: string | null;
};

export type FixtureDraft = {
  stage: 'league' | 'group' | 'knockout' | 'playoff' | 'placement';
  round_label: string;
  round_no?: number | null;
  matchday: number | null;
  group_name: string | null;
  group_code?: string | null;
  bracket_slot: number | null;
  tie_key?: string | null;
  leg: number;
  home_participation_id: string | null;
  away_participation_id: string | null;
  scheduled_at?: string | null;
};

export type CsfMatchStatus =
  | 'scheduled' | 'pending' | 'live' | 'submitted' | 'validated'
  | 'disputed' | 'postponed' | 'forfeit' | 'cancelled';

export type CsfMatch = {
  id: string;
  season_id: string;
  phase_id: string | null;
  group_id: string | null;
  tie_id: string | null;
  stage: 'league' | 'group' | 'knockout' | 'playoff' | 'placement';
  round_label: string | null;
  round_no: number | null;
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
  managed_by: string | null;
  closed_at: string | null;
};

export type CsfMatchResult = {
  id: string;
  match_id: string;
  version: number;
  home_score: number;
  away_score: number;
  home_penalties: number | null;
  away_penalties: number | null;
  is_current: boolean;
  validated_at: string | null;
  correction_reason: string | null;
  win_method: 'regular' | 'extra_time' | 'penalties' | 'forfeit' | 'aggregate' | 'draw';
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
  hierarchy_rank: number | null;
  mentor_id: string | null;
};

export type CsfAdminBadge = 'principal' | 'council';

export type CsfAdminHierarchyRow = {
  assignment_id: string;
  member_id: string;
  nickname: string;
  community_code: string;
  avatar_path: string | null;
  role: CsfRole;
  hierarchy_rank: number;
  mentor_id: string | null;
  granted_at: string;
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
