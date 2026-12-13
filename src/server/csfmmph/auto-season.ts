import type { SupabaseClient } from '@supabase/supabase-js';
import { cycleFixtureKind, isRosterComplete } from '@/lib/csfmmph/cycle';
import { groupPhaseConfig, type FormatPlan } from '@/lib/csfmmph/formats';
import { buildFixtures, groupStage } from '@/lib/csfmmph/fixtures';

export type AutoCalendarResult = { launched: boolean; fixtures: number; reason: string };

const IDLE: AutoCalendarResult = { launched: false, fixtures: 0, reason: '' };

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
  if (!phase?.id) return { launched: false, fixtures: 0, reason: 'Phase de groupes introuvable.' };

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
    return { launched: false, fixtures: 0, reason: error instanceof Error ? error.message : 'Format invalide.' };
  }

  const { error: groupsError } = await supabase.rpc('csf_set_phase_groups', {
    p_phase_id: phase.id,
    p_groups: groups,
  });
  if (groupsError) return { launched: false, fixtures: 0, reason: groupsError.message };

  const { error: entriesError } = await supabase.rpc('csf_set_phase_entries', {
    p_phase_id: phase.id,
    p_entries: entries,
  });
  if (entriesError) return { launched: false, fixtures: 0, reason: entriesError.message };

  const { error } = await supabase.rpc('csf_generate_phase_fixtures', {
    p_phase_id: phase.id,
    p_fixtures: fixtures,
  });
  if (error) return { launched: false, fixtures: 0, reason: error.message };
  return { launched: true, fixtures: fixtures.length, reason: '' };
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
  if (!season) return { launched: false, fixtures: 0, reason: 'Saison introuvable.' };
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
  if (capacity === null) return { launched: false, fixtures: 0, reason: 'Capacité non définie.' };

  const ids = (participations ?? []).map((row) => row.id as string).sort();
  if (!isRosterComplete(ids.length, capacity)) {
    return { launched: false, fixtures: 0, reason: `${ids.length}/${capacity} players.` };
  }

  if (kind === 'groups' || kind === 'groups_knockout') {
    if (ids.length !== capacity) {
      return { launched: false, fixtures: 0, reason: `${ids.length}/${capacity} players : effectif exact requis pour les groupes.` };
    }
    return launchGroupPhase(supabase, seasonId, settings as unknown as FormatPlan, ids);
  }

  let fixtures;
  try {
    fixtures = buildFixtures(kind, ids, settings);
  } catch (error) {
    return { launched: false, fixtures: 0, reason: error instanceof Error ? error.message : 'Format invalide.' };
  }
  const { error } = await supabase.rpc('csf_replace_fixtures', { p_season_id: seasonId, p_fixtures: fixtures });
  if (error) return { launched: false, fixtures: 0, reason: error.message };
  return { launched: true, fixtures: fixtures.length, reason: '' };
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
