export type GameTableStatus = 'open' | 'live' | 'finished' | 'cancelled';
export type GameTableMode = 'solo' | 'duel' | 'ffa3' | 'team';

export type GameTableInfo = {
  id: string;
  code: string;
  game: string;
  host_id: string;
  mode: GameTableMode;
  status: GameTableStatus;
  max_players: number;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export type GameTableSeat = {
  user_id: string;
  seat_no: number;
  username: string;
  avatar_url: string | null;
  score: number;
  rank: number | null;
  xp_awarded: number;
  joined_at: string;
  is_host: boolean;
};

export type GameTablePayload = {
  table: GameTableInfo;
  seats: GameTableSeat[];
};

export type GameTableSummary = {
  code: string;
  game: string;
  mode: GameTableMode;
  status: GameTableStatus;
  max_players: number;
  created_at: string;
  host: string;
  seats: number;
};

export function tableStatusLabel(status: GameTableStatus): string {
  if (status === 'open') return 'Ouverte';
  if (status === 'live') return 'En cours';
  if (status === 'finished') return 'Terminée';
  return 'Annulée';
}

export function tableModeLabel(mode: GameTableMode): string {
  if (mode === 'duel') return 'Duel';
  if (mode === 'ffa3') return 'Triangle';
  if (mode === 'team') return 'Équipe';
  return 'Solo';
}

export function seatInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'P';
}
