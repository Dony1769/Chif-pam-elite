import type { SupabaseClient } from '@supabase/supabase-js';
import { cycleFixtureKind, isRosterComplete, settingsFixtureKind } from '@/lib/csfmmph/cycle';
import { groupPhaseConfig, knockoutTwoLegged, type FormatPlan } from '@/lib/csfmmph/formats';
import { buildFixtures, groupKnockoutFixtures, groupStage, type GroupResultInput } from '@/lib/csfmmph/fixtures';

export type AutoCalendarResult = {
  launched: boolean;
  fixtures: number;
  reason: string;
  /** Effectif complet : une absence de calendrier n'est plus une simple attente. */
  rosterComplete: boolean;
};

const IDLE: AutoCalendarResult = { launched: false, fixtures: 0, reason: '', rosterComplete: false };

function groupCode(index: number) {
  return `Groupe ${String.fromCharCode(65 + index)}`;
}

/** Répartit les participants en serpentin, comme la génération de calendrier. */
function serpentine(ids: string[], groups: number) {
  const buckets: string[][] = Array.from({ length: groups }, () => []);
  ids.forEach((id, index) => {
    const row = Math.floor(index / groups);
    const column = row % 2 === 0 ? index % groups : groups - 1 - (index % groups);
    buckets[column].push(id);
  });
  return buckets;
}

/**
 * Phase de groupes : groupes, entrées puis calendrier, dans l'ordre imposé
 * par le moteur (`csf_set_phase_groups`, `csf_set_phase_entries`,
 * `csf_generate_phase_fixtures`).
 */
async function launchGroupPhase(
  supabase: SupabaseClient,
  seasonId: string,
  plan: FormatPlan,
  ids: string[],
): Promise<AutoCalendarResult> {
  const config = groupPhaseConfig(plan);
  const { data: phase } = await supabase
    .from('csf_season_phases')
    .select('id')
    .eq('season_id', seasonId)
    .eq('phase_type', 'group')
    .order('ordinal')
    .limit(1)
    .maybeSingle();
  if (!phase?.id) return { launched: false, fixtures: 0, reason: 'Phase de groupes introuvable.', rosterComplete: true };

  const buckets = serpentine(ids, config.groups);
  const groups = buckets.map((_, index) => ({
    code: groupCode(index),
    name: groupCode(index),
    settings: {},
  }));
  const entries = buckets.flatMap((bucket, index) =>
    bucket.map((id, seed) => ({ participation_id: id, group_code: groupCode(index), seed: seed + 1 })),
  );

  let fixtures;
  try {
    fixtures = groupStage(ids, config.groups, config.doubleRound);
  } catch (error) {
    return { launched: false, fixtures: 0, reason: error instanceof Error ? error.message : 'Format invalide.', rosterComplete: true };
  }

  const { error: groupsError } = await supabase.rpc('csf_set_phase_groups', {
    p_phase_id: phase.id,
    p_groups: groups,
  });
  if (groupsError) return { launched: false, fixtures: 0, reason: groupsError.message, rosterComplete: true };

  const { error: entriesError } = await supabase.rpc('csf_set_phase_entries', {
    p_phase_id: phase.id,
    p_entries: entries,
  });
  if (entriesError) return { launched: false, fixtures: 0, reason: entriesError.message, rosterComplete: true };

  const { error } = await supabase.rpc('csf_generate_phase_fixtures', {
    p_phase_id: phase.id,
    p_fixtures: fixtures,
  });
  if (error) return { launched: false, fixtures: 0, reason: error.message, rosterComplete: true };
  return { launched: true, fixtures: fixtures.length, reason: '', rosterComplete: true };
}

/**
 * Message de retour après une génération tentée : une absence de calendrier sur
 * un effectif complet est une erreur, pas une simple attente.
 */
export function calendarFeedback(result: AutoCalendarResult, participants: number) {
  if (result.launched) {
    return { tone: 'ok' as const, message: `${participants} participant(s) · calendrier généré : ${result.fixtures} matchs.` };
  }
  if (result.rosterComplete && result.reason) {
    return {
      tone: 'error' as const,
      message: `${participants} participant(s) enregistrés, mais le calendrier n’a pas pu être généré : ${result.reason}`,
    };
  }
  return { tone: 'ok' as const, message: `${participants} participant(s) dans la sélection.` };
}

/**
 * Génère le calendrier dès que l'effectif atteint la capacité annoncée.
 * Réservé aux saisons de cycle : les formats à phases gardent leur
 * génération par phase.
 */
export async function ensureSeasonCalendar(
  supabase: SupabaseClient,
  seasonId: string,
): Promise<AutoCalendarResult> {
  const { data: season } = await supabase
    .from('csf_seasons')
    .select('id, status, match_count, settings_snapshot')
    .eq('id', seasonId)
    .maybeSingle();
  if (!season) return { ...IDLE, reason: 'Saison introuvable.' };
  if ((season.match_count as number) > 0) return IDLE;
  if (!['draft', 'registration'].includes(season.status as string)) return IDLE;

  const settings = (season.settings_snapshot ?? {}) as Record<string, unknown>;
  const kind = cycleFixtureKind(settings);
  if (!kind) return IDLE;

  const [{ data: registration }, { data: participations }] = await Promise.all([
    supabase.from('csf_season_registration_settings').select('max_participants').eq('season_id', seasonId).maybeSingle(),
    supabase.from('csf_participations').select('id').eq('season_id', seasonId).eq('status', 'active'),
  ]);
  const capacity = (registration?.max_participants as number | null | undefined) ?? null;
  if (capacity === null) return { ...IDLE, reason: 'Capacité non définie.' };

  const ids = (participations ?? []).map((row) => row.id as string).sort();
  if (!isRosterComplete(ids.length, capacity)) {
    return { ...IDLE, reason: `${ids.length}/${capacity} players.` };
  }
  const rosterComplete = true;

  if (kind === 'groups' || kind === 'groups_knockout') {
    if (ids.length !== capacity) {
      return { launched: false, fixtures: 0, reason: `${ids.length}/${capacity} players : effectif exact requis pour les groupes.`, rosterComplete };
    }
    return launchGroupPhase(supabase, seasonId, settings as unknown as FormatPlan, ids);
  }

  let fixtures;
  try {
    fixtures = buildFixtures(kind, ids, settings);
  } catch (error) {
    return { launched: false, fixtures: 0, reason: error instanceof Error ? error.message : 'Format invalide.', rosterComplete };
  }
  const { error } = await supabase.rpc('csf_replace_fixtures', { p_season_id: seasonId, p_fixtures: fixtures });
  if (error) return { launched: false, fixtures: 0, reason: error.message, rosterComplete };
  return { launched: true, fixtures: fixtures.length, reason: '', rosterComplete };
}

/**
 * Sème la phase finale dès que le dernier match de groupe est validé.
 * Best-effort : la RPC refuse une seconde génération, l'erreur est ignorée.
 */
export async function ensureKnockoutSeeding(
  supabase: SupabaseClient,
  seasonId: string,
): Promise<number> {
  const [{ data: season }, { data: matches }] = await Promise.all([
    supabase.from('csf_seasons').select('settings_snapshot, status').eq('id', seasonId).maybeSingle(),
    supabase
      .from('csf_matches')
      .select('id, stage, status, group_name, home_participation_id, away_participation_id')
      .eq('season_id', seasonId),
  ]);
  if (!season) return 0;

  const settings = (season.settings_snapshot ?? {}) as Record<string, unknown>;
  const kind = settingsFixtureKind(settings);
  if (kind !== 'groups_knockout') return 0;
  if (!['scheduled', 'running'].includes(String(season.status))) return 0;

  const rows = matches ?? [];
  if (rows.some((match) => match.stage === 'knockout')) return 0;
  const groupMatches = rows.filter((match) => match.stage === 'group');
  if (groupMatches.length === 0) return 0;
  if (groupMatches.some((match) => !['validated', 'forfeit'].includes(String(match.status)))) return 0;

  const matchIds = groupMatches.map((match) => match.id as string);
  const { data: resultRows } = await supabase
    .from('csf_match_results')
    .select('match_id, home_score, away_score')
    .in('match_id', matchIds)
    .eq('is_current', true);
  const resultMap = new Map((resultRows ?? []).map((row) => [row.match_id as string, row]));

  const inputs: GroupResultInput[] = [];
  for (const match of groupMatches) {
    const result = resultMap.get(match.id as string);
    if (!result || !match.group_name || !match.home_participation_id || !match.away_participation_id) continue;
    inputs.push({
      group_name: match.group_name as string,
      home_participation_id: match.home_participation_id as string,
      away_participation_id: match.away_participation_id as string,
      home_score: Number(result.home_score),
      away_score: Number(result.away_score),
    });
  }
  if (inputs.length !== groupMatches.length) return 0;

  const config = groupPhaseConfig(settings as unknown as FormatPlan);
  let fixtures;
  try {
    fixtures = groupKnockoutFixtures(inputs, config.qualifiersPerGroup, {
      win: Number(settings.points_win ?? 3),
      draw: Number(settings.points_draw ?? 1),
      loss: Number(settings.points_loss ?? 0),
    }, config.bestThirds, { twoLegged: knockoutTwoLegged(settings as unknown as FormatPlan) });
  } catch {
    return 0;
  }

  const { data, error } = await supabase.rpc('csf_add_knockout_fixtures', {
    p_season_id: seasonId,
    p_fixtures: fixtures,
  });
  if (error) return 0;
  return Number(data ?? fixtures.length);
}

/**
 * Relance la vérification sur toutes les saisons d'une édition : les
 * championnats complets démarrent, les autres restent en inscriptions.
 */
export async function ensureEditionCalendars(supabase: SupabaseClient, editionNo: string | null) {
  if (!editionNo) return 0;
  const { data: seasons } = await supabase
    .from('csf_seasons')
    .select('id, status, match_count')
    .eq('edition_no', editionNo)
    .in('status', ['draft', 'registration']);
  let launched = 0;
  for (const season of seasons ?? []) {
    if ((season.match_count as number) > 0) continue;
    const result = await ensureSeasonCalendar(supabase, season.id as string);
    if (result.launched) launched += 1;
  }
  return launched;
}
