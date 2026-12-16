import { supabase } from './supabase';

export type CpGameStart = {
  ticket_id: string;
  stake_cp: number;
  max_payout_cp: number;
  balance: number;
};

export type CpGameSettle = {
  settled: boolean;
  duplicate?: boolean;
  payout_cp: number;
  balance: number;
};

/** Ouvre un ticket serveur : la mise est débitée et le gain maximal est plafonné. */
export async function startCpGame(
  game: string,
  stakeCp: number,
  maxMultiplier = 3,
  clientRef?: string,
): Promise<CpGameStart> {
  const { data, error } = await supabase.rpc('cp_game_start', {
    p_game: game,
    p_stake_cp: Math.max(0, Math.floor(stakeCp)),
    p_max_multiplier: maxMultiplier,
    p_client_ref: clientRef ?? null,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Ticket de partie indisponible.');
  return data as CpGameStart;
}

/** Clôt le ticket. Le serveur plafonne le gain et n'accorde le profit que dans le budget. */
export async function settleCpGame(ticketId: string | null | undefined, gainCp: number): Promise<CpGameSettle | null> {
  if (!ticketId) return null;
  const { data, error } = await supabase.rpc('cp_game_settle', {
    p_ticket_id: ticketId,
    p_gain_cp: Math.max(0, Math.floor(gainCp)),
  });
  if (error) throw new Error(error.message);
  return (data ?? null) as CpGameSettle | null;
}
