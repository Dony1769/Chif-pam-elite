'use server';

import { revalidatePath } from 'next/cache';
import { csfServerClient } from '@/server/csfmmph/client';
import { canManageChampionship, getCsfSession } from '@/server/csfmmph/session';
import { recordCsfIncident } from '@/server/csfmmph/incidents';
import { STATS_KEYS } from '@/lib/csfmmph/match-stats';
import { revalidateRankings } from '@/server/csfmmph/revalidate';
import { ensureKnockoutSeeding } from '@/server/csfmmph/auto-season';
import { autoCloseSeason } from '@/server/csfmmph/auto-close';

export type MatchResultState = { ok: boolean; message: string };

export type MatchStatsInput = {
  matchId: string;
  seasonId: string;
  slug: string;
  stats: Record<string, number | null>;
};

export type MatchResultInput = {
  matchId: string;
  seasonId: string;
  slug: string;
  homeScore: number;
  awayScore: number;
  homePenalties: number | null;
  awayPenalties: number | null;
  reason?: string;
  /** false : le match reste ouvert, le score est provisoire. */
  finalize?: boolean;
};

const COUNTED_STATUSES = new Set(['validated', 'forfeit', 'disputed']);

function clampScore(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(99, Math.max(0, Math.trunc(value)));
}

function cleanMessage(message: string | undefined, fallback: string) {
  const text = message?.replace(/^CSFMMPH:\s*/i, '').trim();
  return text || fallback;
}

/**
 * Une erreur inattendue (réseau, délai, identifiant d'action périmé) est tracée
 * puis rendue au dialogue : la page de saisie ne doit jamais tomber sur la page
 * d'incident, dont la référence ne dit rien à la direction.
 */
async function guard(
  scope: string,
  input: { slug?: string; matchId?: string },
  run: () => Promise<MatchResultState>,
): Promise<MatchResultState> {
  try {
    return await run();
  } catch (error) {
    await recordCsfIncident(scope, error, { slug: input.slug ?? null, matchId: input.matchId ?? null });
    return { ok: false, message: 'Enregistrement interrompu. Réessayez dans un instant.' };
  }
}

export async function saveMatchResultAction(input: MatchResultInput): Promise<MatchResultState> {
  return guard('save-match-result', input, () => saveMatchResult(input));
}

async function saveMatchResult(input: MatchResultInput): Promise<MatchResultState> {
  const session = await getCsfSession();
  if (!session) return { ok: false, message: 'Session expirée : reconnectez-vous.' };

  const supabase = await csfServerClient();
  const { data: season } = await supabase
    .from('csf_seasons')
    .select('id, championship_id, status')
    .eq('id', input.seasonId)
    .maybeSingle();

  if (!season) return { ok: false, message: 'Saison introuvable.' };
  if (!canManageChampionship(session, season.championship_id as string)) {
    return { ok: false, message: 'Droits insuffisants sur ce championnat.' };
  }
  if (season.status === 'archived') {
    return { ok: false, message: 'Saison archivée : les résultats sont figés.' };
  }

  const { data: match } = await supabase
    .from('csf_matches')
    .select('id, season_id, status, phase_id')
    .eq('id', input.matchId)
    .maybeSingle();

  if (!match || match.season_id !== input.seasonId) {
    return { ok: false, message: 'Match introuvable dans cette saison.' };
  }

  const scores = {
    p_match_id: input.matchId,
    p_home_score: clampScore(input.homeScore),
    p_away_score: clampScore(input.awayScore),
    p_home_penalties: input.homePenalties,
    p_away_penalties: input.awayPenalties,
  };

  const status = match.status as string;
  const correcting = COUNTED_STATUSES.has(status);
  const finalize = input.finalize !== false;

  if (correcting) {
    const { error } = await supabase.rpc('csf_correct_result_v2', {
      ...scores,
      p_reason: input.reason?.trim() || 'Correction depuis la page du championnat',
    });
    if (error) return { ok: false, message: cleanMessage(error.message, 'Correction impossible.') };
  } else if (!finalize) {
    const { error } = await supabase.rpc('csf_save_live_result', scores);
    if (error) return { ok: false, message: cleanMessage(error.message, 'Enregistrement impossible.') };
  } else {
    const { error: submitError } = await supabase.rpc('csf_submit_result_v2', scores);
    if (submitError) return { ok: false, message: cleanMessage(submitError.message, 'Saisie impossible.') };

    const { error: validateError } = await supabase.rpc('csf_validate_result_v2', { p_match_id: input.matchId });
    if (validateError) return { ok: false, message: cleanMessage(validateError.message, 'Validation impossible.') };

    if (match.phase_id) {
      await supabase.rpc('csf_mark_phase_complete', { p_phase_id: match.phase_id });
    }
  }

  // Dernier match de groupe : le tableau final doit exister avant que la page
  // ne soit régénérée, sinon il faut attendre une action manuelle. Appelé aussi
  // après une correction, au cas où le tableau n'aurait pas encore été semé.
  await ensureKnockoutSeeding(supabase, input.seasonId);
  if (!correcting) {
    await supabase.rpc('csf_refresh_closure_readiness', { p_season_id: input.seasonId });
  }
  await autoCloseSeason(input.seasonId, supabase);

  revalidatePath(`/csfmmph/championships/${input.slug}`);
  revalidatePath(`/csfmmph/seasons/${input.seasonId}`);
  revalidateRankings();

  const message = correcting
    ? 'Résultat corrigé et classement actualisé.'
    : finalize
      ? 'Résultat enregistré et validé.'
      : 'Score enregistré : match ouvert, à terminer.';

  return { ok: true, message };
}


/**
 * Relevés avancés d'un match. Un formulaire vidé retire la ligne : la note
 * repart alors des seules valeurs neutres.
 */
export async function saveMatchStatsAction(input: MatchStatsInput): Promise<MatchResultState> {
  return guard('save-match-stats', input, () => saveMatchStats(input));
}

async function saveMatchStats(input: MatchStatsInput): Promise<MatchResultState> {
  const session = await getCsfSession();
  if (!session) return { ok: false, message: 'Session expirée : reconnectez-vous.' };

  const supabase = await csfServerClient();
  const { data: season } = await supabase
    .from('csf_seasons')
    .select('id, championship_id, status')
    .eq('id', input.seasonId)
    .maybeSingle();

  if (!season) return { ok: false, message: 'Saison introuvable.' };
  if (!canManageChampionship(session, season.championship_id as string)) {
    return { ok: false, message: 'Droits insuffisants sur ce championnat.' };
  }

  const payload: Record<string, number | null> = {};
  let filled = 0;
  for (const key of STATS_KEYS) {
    for (const side of ['home', 'away'] as const) {
      const field = `${side}${key.charAt(0).toUpperCase()}${key.slice(1)}`;
      const raw = input.stats[field];
      const value = typeof raw === 'number' && Number.isFinite(raw) ? Math.trunc(raw) : null;
      payload[field] = value;
      if (value !== null) filled += 1;
    }
  }

  if (filled === 0) {
    const { error } = await supabase.rpc('csf_clear_match_stats', { p_match_id: input.matchId });
    if (error) return { ok: false, message: cleanMessage(error.message, 'Statistiques non retirées.') };
    return { ok: true, message: 'Statistiques retirées : la note repart du résultat seul.' };
  }

  const { error } = await supabase.rpc('csf_set_match_stats', {
    p_match_id: input.matchId,
    p_payload: payload,
  });
  if (error) return { ok: false, message: cleanMessage(error.message, 'Statistiques non enregistrées.') };

  revalidatePath(`/csfmmph/championships/${input.slug}`);
  revalidatePath(`/csfmmph/seasons/${input.seasonId}`);
  revalidateRankings();
  return { ok: true, message: 'Statistiques enregistrées : les notes en tiennent compte.' };
}
