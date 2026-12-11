'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { validateCycleConfig } from '@/lib/csfmmph/cycle';
import { buildPhaseFixtures, initialEntries, qualifiedEntries, type PhaseEntryInput } from '@/lib/csfmmph/engine';
import { buildFixtures } from '@/lib/csfmmph/fixtures';
import { isFormatKind, legacyPlan, type FormatPlanPhase } from '@/lib/csfmmph/formats';
import { csfServerClient } from '@/server/csfmmph/client';
import { principalLeagueConflict } from '@/server/csfmmph/eligibility';
import { getCsfSession } from '@/server/csfmmph/session';

function back(path: string, key: 'ok' | 'error', message?: string): never {
  redirect(`${path}?${key}=${encodeURIComponent(message || (key === 'ok' ? 'Opération enregistrée.' : 'Opération impossible.'))}`);
}

function message(error: { message?: string } | null, fallback: string) {
  return error?.message?.replace(/^CSFMMPH:\s*/i, '') || fallback;
}

async function seasonAccess(seasonId: string) {
  const session = await getCsfSession();
  if (!session) redirect('/csfmmph/login');
  const supabase = await csfServerClient();
  const { data } = await supabase.from('csf_seasons').select('id, championship_id, settings_snapshot').eq('id', seasonId).maybeSingle();
  if (!data) back('/csfmmph/admin', 'error', 'Saison introuvable.');
  const allowed = session.isPrincipal || session.championshipIds.includes(data.championship_id as string);
  if (!allowed) back('/csfmmph/admin', 'error', 'Droits insuffisants sur cette saison.');
  return { session, supabase, season: data };
}

function phaseSettings(value: Record<string, unknown>): FormatPlanPhase {
  return value as unknown as FormatPlanPhase;
}

async function setPhaseStructure(
  supabase: Awaited<ReturnType<typeof csfServerClient>>,
  phaseId: string,
  phase: Record<string, unknown>,
  entries: PhaseEntryInput[],
) {
  if (phase.phase_type === 'group') {
    const codes = [...new Set(entries.map((entry) => entry.group_code).filter(Boolean))] as string[];
    const groups = codes.map((code) => ({ code, name: `Groupe ${code}` }));
    const { error: groupError } = await supabase.rpc('csf_set_phase_groups', { p_phase_id: phaseId, p_groups: groups });
    if (groupError) throw new Error(message(groupError, 'Préparation des groupes impossible.'));
  }
  const payload = entries.map((entry) => ({
    participation_id: entry.participation_id,
    group_code: entry.group_code ?? null,
    seed: entry.seed ?? null,
    entry_type: entry.entry_type ?? 'direct',
    source_phase_id: entry.source_phase_id ?? null,
    source_position: entry.source_position ?? null,
  }));
  const { error } = await supabase.rpc('csf_set_phase_entries', { p_phase_id: phaseId, p_entries: payload });
  if (error) throw new Error(message(error, 'Enregistrement des entrées impossible.'));
}

export async function createChampionshipV2Action(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_create_championship_v2', {
    p_slug: String(formData.get('slug') ?? ''),
    p_name: String(formData.get('name') ?? ''),
    p_kind: String(formData.get('kind') ?? 'league'),
    p_tier: formData.get('tier') ? Number(formData.get('tier')) : null,
    p_description: String(formData.get('description') ?? '') || null,
    p_short_name: String(formData.get('shortName') ?? '') || null,
    p_is_permanent: formData.get('isPermanent') !== null,
  });
  if (error) back('/csfmmph/admin', 'error', message(error, 'Création du championnat impossible.'));
  revalidatePath('/csfmmph/admin');
  revalidatePath('/csfmmph/championships');
  back('/csfmmph/admin', 'ok', 'Championnat créé.');
}

export async function createFormatPlanAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const plan = JSON.parse(String(formData.get('plan') ?? '{}')) as Record<string, unknown>;
  const { error } = await supabase.rpc('csf_create_format_v2', {
    p_name: String(formData.get('name') ?? ''),
    p_plan: plan,
    p_description: String(formData.get('description') ?? '') || null,
  });
  if (error) back('/csfmmph/admin/formats', 'error', message(error, 'Création du format impossible.'));
  revalidatePath('/csfmmph/admin');
  revalidatePath('/csfmmph/admin/formats');
  back('/csfmmph/admin/formats', 'ok', 'Format multi-phases créé.');
}

type CycleChampionship = {
  id: string;
  name: string;
  rules?: Record<string, unknown> | null;
};

function cycleFlags(championship: CycleChampionship) {
  const rules = championship.rules ?? {};
  return {
    main: rules.is_main === true || rules.is_main === 'true',
    championsLeague: rules.is_champions_league === true || rules.is_champions_league === 'true',
  };
}

async function launchCycleInternal(
  supabase: Awaited<ReturnType<typeof csfServerClient>>,
  label: string,
) {
  const [{ data: championships }, { data: seasons }] = await Promise.all([
    supabase.from('csf_championships').select('id, name, rules'),
    supabase.from('csf_seasons').select('*').eq('edition_no', label),
  ]);
  const main = ((championships ?? []) as CycleChampionship[]).filter((championship) => {
    const flags = cycleFlags(championship);
    return flags.main && !flags.championsLeague;
  });
  if (main.length === 0) return { launched: 0, reason: 'Aucun championnat principal configuré.' };

  const mainIds = new Set(main.map((championship) => championship.id));
  const mainSeasons = (seasons ?? []).filter((season) => mainIds.has(season.championship_id as string));
  if (mainSeasons.length !== main.length) {
    return { launched: 0, reason: 'Toutes les saisons principales ne sont pas encore créées.' };
  }

  const seasonIds = mainSeasons.map((season) => season.id as string);
  const [{ data: settings }, { data: participations }] = await Promise.all([
    supabase.from('csf_season_registration_settings').select('*').in('season_id', seasonIds),
    supabase.from('csf_participations').select('id, season_id, status').in('season_id', seasonIds).eq('status', 'active'),
  ]);
  const capacityBySeason = new Map((settings ?? []).map((row) => [row.season_id as string, row.max_participants as number | null]));
  const participantsBySeason = new Map<string, string[]>();
  for (const participation of participations ?? []) {
    const list = participantsBySeason.get(participation.season_id as string) ?? [];
    list.push(participation.id as string);
    participantsBySeason.set(participation.season_id as string, list);
  }

  const ready: Array<{ championship: CycleChampionship; season: Record<string, unknown>; ids: string[] }> = [];
  for (const championship of main) {
    const season = mainSeasons.find((row) => row.championship_id === championship.id);
    if (!season) return { launched: 0, reason: `Saison introuvable pour ${championship.name}.` };
    if ((season.match_count as number) > 0) continue;
    const capacity = capacityBySeason.get(season.id as string) ?? null;
    const ids = (participantsBySeason.get(season.id as string) ?? []).sort();
    if (capacity !== null && ids.length < capacity) {
      return { launched: 0, reason: `${championship.name} : ${ids.length}/${capacity} players.` };
    }
    if (ids.length < 2) return { launched: 0, reason: `${championship.name} : au moins deux players sont requis.` };
    ready.push({ championship, season, ids });
  }

  for (const item of ready) {
    const snapshot = (item.season.settings_snapshot ?? {}) as Record<string, unknown>;
    const kind = String(snapshot.kind ?? snapshot.legacy_kind ?? 'league_double');
    let fixtures;
    try {
      fixtures = buildFixtures(kind, item.ids, snapshot);
    } catch (error) {
      return { launched: 0, reason: error instanceof Error ? error.message : 'Format invalide.' };
    }
    const { error } = await supabase.rpc('csf_replace_fixtures', { p_season_id: item.season.id, p_fixtures: fixtures });
    if (error) return { launched: 0, reason: message(error, `Calendrier de ${item.championship.name} impossible.`) };
  }

  return { launched: ready.length, reason: '' };
}

export async function createSeasonCycleAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const label = String(formData.get('label') ?? '').trim();
  const capacity = Number(formData.get('capacity') ?? 0);
  const direct = Number(formData.get('direct') ?? 0);
  const playoff = Number(formData.get('playoff') ?? 0);
  const invalid = validateCycleConfig({ capacity, direct, playoff });
  if (invalid) back('/csfmmph/admin/season', 'error', invalid);
  if (!label) back('/csfmmph/admin/season', 'error', 'Donnez un nom à la saison.');

  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_create_cycle_v1', {
    p_label: label,
    p_capacity: capacity,
    p_direct: direct,
    p_playoff: playoff,
    p_copy_previous: formData.get('copyPrevious') !== null,
    p_domestic_kind: 'league_double',
  });
  if (error) back('/csfmmph/admin/season', 'error', message(error, 'Création de la saison impossible.'));

  const launch = await launchCycleInternal(supabase, label);
  revalidatePath('/csfmmph/admin');
  revalidatePath('/csfmmph/admin/season');
  revalidatePath('/csfmmph/championships');
  back(
    '/csfmmph/admin/season',
    'ok',
    launch.launched > 0
      ? `${label} créée et lancée sur ${launch.launched} championnat(s).`
      : `${label} créée. En attente : ${launch.reason}`,
  );
}

export async function launchCycleAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const label = String(formData.get('label') ?? '').trim();
  if (!label) back('/csfmmph/admin/season', 'error', 'Saison introuvable.');
  const supabase = await csfServerClient();
  const launch = await launchCycleInternal(supabase, label);
  if (launch.launched === 0) back('/csfmmph/admin/season', 'error', launch.reason || 'Lancement impossible.');
  revalidatePath('/csfmmph/admin/season');
  revalidatePath('/csfmmph/championships');
  back('/csfmmph/admin/season', 'ok', `${label} lancée sur ${launch.launched} championnat(s).`);
}

export async function closeCycleAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const label = String(formData.get('label') ?? '').trim();
  if (!label) back('/csfmmph/admin/season', 'error', 'Saison introuvable.');
  const supabase = await csfServerClient();
  const { data, error } = await supabase.rpc('csf_close_cycle_v1', { p_label: label });
  if (error) back('/csfmmph/admin/season', 'error', message(error, 'Clôture impossible.'));
  const closed = Number((data as { closed?: number } | null)?.closed ?? 0);
  revalidatePath('/csfmmph/admin');
  revalidatePath('/csfmmph/admin/season');
  revalidatePath('/csfmmph/records');
  revalidatePath('/csfmmph/hall-of-fame');
  back('/csfmmph/admin/season', 'ok', closed > 0 ? `${label} clôturée. Archives et qualifications générées.` : `${label} était déjà clôturée.`);
}

export async function saveCycleChampionshipsAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const mainIds = formData.getAll('mainIds').map(String).filter(Boolean);
  const clId = String(formData.get('clId') ?? '') || null;
  if (mainIds.length < 2) back('/csfmmph/admin/season', 'error', 'Sélectionnez au moins deux championnats principaux.');
  if (!clId) back('/csfmmph/admin/season', 'error', 'Désignez la Ligue des Champions.');
  if (mainIds.includes(clId)) back('/csfmmph/admin/season', 'error', 'La Ligue des Champions ne peut pas être un championnat principal.');
  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_set_championship_cycle_roles', { p_main_ids: mainIds, p_cl_id: clId });
  if (error) back('/csfmmph/admin/season', 'error', message(error, 'Configuration impossible.'));
  revalidatePath('/csfmmph/admin/season');
  revalidatePath('/csfmmph/championships');
  back('/csfmmph/admin/season', 'ok', 'Championnats du cycle enregistrés.');
}

export async function createSeasonV2Action(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const formatVersionId = String(formData.get('formatVersionId') ?? '');
  const [{ data: version }, { data: format }] = await Promise.all([
    supabase.from('csf_format_versions').select('settings').eq('id', formatVersionId).maybeSingle(),
    supabase.from('csf_format_versions').select('csf_championship_formats(kind)').eq('id', formatVersionId).maybeSingle(),
  ]);
  const kind = (format?.csf_championship_formats as { kind?: string } | null)?.kind ?? 'league_single';
  const normalized = isFormatKind(kind)
    ? legacyPlan(kind, (version?.settings ?? {}) as Record<string, unknown>)
    : (version?.settings as Record<string, unknown> | undefined) ?? null;
  const plan = String(formData.get('plan') ?? '');
  const registration = {
    min_participants: Number(formData.get('minParticipants') ?? 2),
    max_participants: formData.get('maxParticipants') ? Number(formData.get('maxParticipants')) : null,
    team_selection_enabled: formData.get('teamSelection') !== null,
    waitlist_enabled: formData.get('waitlist') !== null,
    allow_duplicate_clubs: formData.get('duplicateClubs') !== null,
    auto_accept_applications: formData.get('autoAccept') !== null,
    requires_approval: formData.get('requiresApproval') !== null,
  };
  const { error } = await supabase.rpc('csf_create_season_v2', {
    p_championship_id: String(formData.get('championshipId') ?? ''),
    p_label: String(formData.get('label') ?? ''),
    p_format_version_id: String(formData.get('formatVersionId') ?? ''),
    p_start_date: String(formData.get('startDate') ?? '') || null,
    p_end_date: String(formData.get('endDate') ?? '') || null,
    p_edition_no: String(formData.get('editionNo') ?? '') || null,
    p_plan: plan ? JSON.parse(plan) : normalized,
    p_registration: registration,
  });
  if (error) back('/csfmmph/admin', 'error', message(error, 'Création de la saison impossible.'));
  revalidatePath('/csfmmph/admin');
  back('/csfmmph/admin', 'ok', 'Saison multi-phases créée.');
}

export async function updateRegistrationAction(formData: FormData) {
  const seasonId = String(formData.get('seasonId') ?? '');
  const { supabase, season } = await seasonAccess(seasonId);
  const settings = {
    min_participants: Number(formData.get('minParticipants') ?? 2),
    max_participants: formData.get('maxParticipants') ? Number(formData.get('maxParticipants')) : null,
    team_selection_enabled: formData.get('teamSelection') !== null,
    waitlist_enabled: formData.get('waitlist') !== null,
    allow_duplicate_clubs: formData.get('duplicateClubs') !== null,
    auto_accept_applications: formData.get('autoAccept') !== null,
    requires_approval: formData.get('requiresApproval') !== null,
    notes: String(formData.get('notes') ?? '') || null,
  };
  const { error } = await supabase.rpc('csf_update_season_registration', { p_season_id: seasonId, p_settings: settings });
  if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Mise à jour impossible.'));
  revalidatePath(`/csfmmph/seasons/${seasonId}`);
  back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'ok', 'Paramètres d’inscription enregistrés.');
}

export async function saveClubAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_save_club', {
    p_id: String(formData.get('id') ?? '') || null,
    p_slug: String(formData.get('slug') ?? ''),
    p_name: String(formData.get('name') ?? ''),
    p_short_name: String(formData.get('shortName') ?? '') || null,
    p_country: String(formData.get('country') ?? '') || null,
    p_league_name: String(formData.get('leagueName') ?? '') || null,
    p_logo_path: String(formData.get('logoPath') ?? '') || null,
    p_primary_color: String(formData.get('primaryColor') ?? '') || null,
    p_secondary_color: String(formData.get('secondaryColor') ?? '') || null,
    p_external_ref: String(formData.get('externalRef') ?? '') || null,
    p_active: formData.get('active') !== null,
  });
  if (error) back('/csfmmph/admin/clubs', 'error', message(error, 'Enregistrement du club impossible.'));
  revalidatePath('/csfmmph/admin/clubs');
  back('/csfmmph/admin/clubs', 'ok', 'Club enregistré.');
}

export async function setSeasonClubsAction(formData: FormData) {
  const seasonId = String(formData.get('seasonId') ?? '');
  const { supabase, season } = await seasonAccess(seasonId);
  const ids = formData.getAll('clubIds').map(String).filter(Boolean);
  const { error } = await supabase.rpc('csf_set_season_clubs', { p_season_id: seasonId, p_club_ids: ids });
  if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Clubs non enregistrés.'));
  back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'ok', `${ids.length} club(s) autorisé(s).`);
}

export async function submitApplicationAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session) redirect('/csfmmph/login');
  const seasonId = String(formData.get('seasonId') ?? '');
  const supabase = await csfServerClient();
  const conflict = await principalLeagueConflict(supabase, seasonId, session.member.id);
  if (conflict) back(`/csfmmph/seasons/${seasonId}`, 'error', conflict);
  const { error } = await supabase.rpc('csf_submit_application', {
    p_season_id: seasonId,
    p_club_id: String(formData.get('clubId') ?? '') || null,
    p_message: String(formData.get('message') ?? '') || null,
  });
  if (error) back(`/csfmmph/seasons/${seasonId}`, 'error', message(error, 'Candidature impossible.'));
  revalidatePath('/csfmmph/dashboard');
  revalidatePath(`/csfmmph/seasons/${seasonId}`);
  back(`/csfmmph/seasons/${seasonId}`, 'ok', 'Candidature enregistrée.');
}

export async function decideApplicationAction(formData: FormData) {
  await seasonAccess(String(formData.get('seasonId') ?? ''));
  const supabase = await csfServerClient();
  const applicationId = String(formData.get('applicationId') ?? '');
  if (String(formData.get('decision') ?? '') === 'accepted') {
    const { data: application } = await supabase
      .from('csf_season_applications')
      .select('member_id, season_id')
      .eq('id', applicationId)
      .maybeSingle();
    if (application) {
      const conflict = await principalLeagueConflict(supabase, application.season_id as string, application.member_id as string);
      if (conflict) back('/csfmmph/admin/applications', 'error', conflict);
    }
  }
  const { error } = await supabase.rpc('csf_decide_application', {
    p_application_id: applicationId,
    p_decision: String(formData.get('decision') ?? ''),
    p_reason: String(formData.get('reason') ?? '') || null,
  });
  if (error) back('/csfmmph/admin/applications', 'error', message(error, 'Décision impossible.'));
  revalidatePath('/csfmmph/admin/applications');
  revalidatePath('/csfmmph/dashboard');
  back('/csfmmph/admin/applications', 'ok', 'Candidature traitée.');
}

export async function withdrawApplicationAction(formData: FormData) {
  await getCsfSession();
  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_withdraw_application', {
    p_application_id: String(formData.get('applicationId') ?? ''),
    p_reason: String(formData.get('reason') ?? '') || null,
  });
  if (error) back('/csfmmph/dashboard', 'error', message(error, 'Retrait impossible.'));
  revalidatePath('/csfmmph/dashboard');
  back('/csfmmph/dashboard', 'ok', 'Candidature retirée.');
}

export async function addParticipantAction(formData: FormData) {
  const seasonId = String(formData.get('seasonId') ?? '');
  const { supabase, season } = await seasonAccess(seasonId);
  const conflict = await principalLeagueConflict(supabase, seasonId, String(formData.get('memberId') ?? ''));
  if (conflict) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', conflict);
  const { error } = await supabase.rpc('csf_add_participant_manual', {
    p_season_id: seasonId,
    p_member_id: String(formData.get('memberId') ?? ''),
    p_club_id: String(formData.get('clubId') ?? '') || null,
    p_display_name: String(formData.get('displayName') ?? '') || null,
  });
  if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Inscription impossible.'));
  back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'ok', 'Participant ajouté.');
}

export async function removeParticipantAction(formData: FormData) {
  const seasonId = String(formData.get('seasonId') ?? '');
  const { supabase, season } = await seasonAccess(seasonId);
  const { error } = await supabase.rpc('csf_remove_participant_v2', {
    p_participation_id: String(formData.get('participationId') ?? ''),
    p_reason: String(formData.get('reason') ?? 'Retrait administratif'),
  });
  if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Retrait impossible.'));
  back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'ok', 'Participant retiré.');
}

export async function generatePhaseAction(formData: FormData) {
  const seasonId = String(formData.get('seasonId') ?? '');
  const phaseId = String(formData.get('phaseId') ?? '');
  const { supabase, season } = await seasonAccess(seasonId);
  const redirectPath = `/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`;

  const { data: phase } = await supabase.from('csf_season_phases').select('*').eq('id', phaseId).maybeSingle();
  if (!phase) back(redirectPath, 'error', 'Phase introuvable.');
  const [{ data: existingEntries }, { data: groupRows }] = await Promise.all([
    supabase.from('csf_phase_entries').select('*').eq('phase_id', phaseId),
    supabase.from('csf_phase_groups').select('id, code').eq('phase_id', phaseId),
  ]);
  const groupCodeById = new Map((groupRows ?? []).map((group) => [group.id as string, group.code as string]));
  let entries: PhaseEntryInput[] = (existingEntries ?? []).map((entry) => ({
    participation_id: entry.participation_id as string,
    group_code: entry.group_id ? groupCodeById.get(entry.group_id as string) ?? null : null,
    seed: entry.seed as number | null,
    entry_type: entry.entry_type as PhaseEntryInput['entry_type'],
    source_phase_id: entry.source_phase_id as string | null,
    source_position: entry.source_position as number | null,
  }));

  if (entries.length === 0) {
    const settings = phaseSettings((phase.settings ?? {}) as Record<string, unknown>);
    const { data: phases } = await supabase.from('csf_season_phases').select('*').eq('season_id', seasonId).order('ordinal');
    const currentPhase = (phases ?? []).find((row) => row.id === phaseId);
    const sourcePhase = currentPhase?.source_phase_id
      ? (phases ?? []).find((row) => row.id === currentPhase.source_phase_id)
      : (phases ?? []).filter((row) => (row.ordinal as number) < (currentPhase?.ordinal as number)).at(-1);

    if (!sourcePhase) {
      const { data: participations } = await supabase.from('csf_participations').select('id').eq('season_id', seasonId).eq('status', 'active');
      entries = initialEntries(settings, (participations ?? []).map((p) => p.id as string));
    } else {
      const { data: standings, error: standingError } = await supabase.rpc('csf_phase_standings', { p_phase_id: sourcePhase.id });
      if (standingError) back(redirectPath, 'error', message(standingError, 'Classement source indisponible.'));
      const rows = (standings ?? []).map((row: Record<string, unknown>) => ({
        participation_id: row.participation_id as string,
        group_name: (row.group_name as string | null) ?? null,
        position: Number(row.position),
        points: Number(row.points),
      }));
      if (settings.type === 'placement') {
        const { data: ties } = await supabase.from('csf_ties').select('*').eq('phase_id', sourcePhase.id).eq('round_no', 2);
        const losers = (ties ?? []).flatMap((tie) => {
          const winner = tie.winner_participation_id;
          return [tie.home_participation_id, tie.away_participation_id]
            .filter((id): id is string => Boolean(id) && id !== winner);
        });
        entries = [...new Set(losers)].slice(0, 2).map((id, index) => ({ participation_id: id, seed: index + 1, entry_type: 'qualified' as const }));
      } else {
        entries = qualifiedEntries(rows, settings, Number((sourcePhase.settings as Record<string, unknown>)?.qualifiers_per_group ?? 2));
      }
    }
    if (entries.length < 2) back(redirectPath, 'error', 'Pas assez de qualifiés pour générer cette phase.');
    await setPhaseStructure(supabase, phaseId, phase, entries);
  }

  if (phase.phase_type === 'group') {
    const { data: groups } = await supabase.from('csf_phase_groups').select('code').eq('phase_id', phaseId);
    const known = new Set((groups ?? []).map((group) => group.code as string));
    const missing = entries.map((entry) => entry.group_code).filter((code): code is string => typeof code === 'string' && !known.has(code));
    if (missing.length > 0) {
      await setPhaseStructure(supabase, phaseId, phase, entries);
    }
  }

  let fixtures;
  try {
    fixtures = buildPhaseFixtures(phaseSettings((phase.settings ?? {}) as Record<string, unknown>), entries);
  } catch (error) {
    back(redirectPath, 'error', error instanceof Error ? error.message : 'Format invalide.');
  }
  const { error } = await supabase.rpc('csf_generate_phase_fixtures', { p_phase_id: phaseId, p_fixtures: fixtures });
  if (error) back(redirectPath, 'error', message(error, 'Génération du calendrier impossible.'));

  await supabase.rpc('csf_refresh_closure_readiness', { p_season_id: seasonId });
  revalidatePath(`/csfmmph/seasons/${seasonId}`);
  back(redirectPath, 'ok', `${fixtures.length} match(s) généré(s).`);
}

export async function saveQualificationRuleAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_save_qualification_rule', {
    p_id: String(formData.get('id') ?? '') || null,
    p_source_championship_id: String(formData.get('sourceChampionshipId') ?? ''),
    p_position_from: Number(formData.get('positionFrom') ?? 1),
    p_position_to: Number(formData.get('positionTo') ?? 1),
    p_type: String(formData.get('qualificationType') ?? 'direct'),
    p_target_championship_id: String(formData.get('targetChampionshipId') ?? ''),
    p_target_phase_code: String(formData.get('targetPhaseCode') ?? '') || null,
    p_priority: Number(formData.get('priority') ?? 100),
    p_active: formData.get('active') !== null,
    p_notes: String(formData.get('notes') ?? '') || null,
  });
  if (error) back('/csfmmph/admin/qualifications', 'error', message(error, 'Règle non enregistrée.'));
  revalidatePath('/csfmmph/admin/qualifications');
  back('/csfmmph/admin/qualifications', 'ok', 'Règle de qualification enregistrée.');
}

export async function placePendingQualificationsAction(formData: FormData) {
  const seasonId = String(formData.get('targetSeasonId') ?? '');
  const season = await seasonAccess(seasonId);
  const { supabase } = season;
  const { data, error } = await supabase.rpc('csf_place_pending_qualifications', { p_target_season_id: seasonId });
  if (error) back(`/csfmmph/admin/championships/${season.season.championship_id}?season=${seasonId}`, 'error', message(error, 'Placement impossible.'));
  revalidatePath(`/csfmmph/seasons/${seasonId}`);
  back(`/csfmmph/admin/championships/${season.season.championship_id}?season=${seasonId}`, 'ok', `${data ?? 0} qualification(s) placée(s).`);
}

export async function scheduleMatchAction(formData: FormData) {
  const seasonId = String(formData.get('seasonId') ?? '');
  const access = await seasonAccess(seasonId);
  const { supabase } = access;
  const { error } = await supabase.rpc('csf_set_match_schedule', {
    p_match_id: String(formData.get('matchId') ?? ''),
    p_scheduled_at: String(formData.get('scheduledAt') ?? '') || null,
    p_managed_by: String(formData.get('managedBy') ?? '') || null,
  });
  if (error) back(`/csfmmph/admin/championships/${access.season.championship_id}?season=${seasonId}`, 'error', message(error, 'Programmation impossible.'));
  back(`/csfmmph/admin/championships/${access.season.championship_id}?season=${seasonId}`, 'ok', 'Match programmé.');
}

export async function exceptionCorrectionAction(formData: FormData) {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const { error } = await supabase.rpc('csf_exception_correct_result', {
    p_match_id: String(formData.get('matchId') ?? ''),
    p_home_score: Number(formData.get('homeScore') ?? 0),
    p_away_score: Number(formData.get('awayScore') ?? 0),
    p_reason: String(formData.get('reason') ?? ''),
    p_home_penalties: formData.get('homePenalties') ? Number(formData.get('homePenalties')) : null,
    p_away_penalties: formData.get('awayPenalties') ? Number(formData.get('awayPenalties')) : null,
  });
  if (error) back('/csfmmph/admin', 'error', message(error, 'Correction historique impossible.'));
  revalidatePath('/csfmmph/admin');
  back('/csfmmph/admin', 'ok', 'Correction historique enregistrée avec révision.');
}

export async function setParticipationClubAction(formData: FormData) {
  const seasonId = String(formData.get('seasonId') ?? '');
  const access = await seasonAccess(seasonId);
  const { supabase } = access;
  const { error } = await supabase.rpc('csf_set_participation_club', {
    p_participation_id: String(formData.get('participationId') ?? ''),
    p_club_id: String(formData.get('clubId') ?? '') || null,
  });
  if (error) back(`/csfmmph/admin/championships/${access.season.championship_id}?season=${seasonId}`, 'error', message(error, 'Affectation du club impossible.'));
  back(`/csfmmph/admin/championships/${access.season.championship_id}?season=${seasonId}`, 'ok', 'Club de participation mis à jour.');
}
