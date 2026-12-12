import type { SupabaseClient } from '@supabase/supabase-js';
import { cycleFixtureKind, isRosterComplete } from '@/lib/csfmmph/cycle';
import { buildFixtures } from '@/lib/csfmmph/fixtures';

export type AutoCalendarResult = { launched: boolean; fixtures: number; reason: string };

const IDLE: AutoCalendarResult = { launched: false, fixtures: 0, reason: '' };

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
