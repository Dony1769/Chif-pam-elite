'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { runAction, stop } from '@/lib/csfmmph/action-result';
import {
  BARRAGE, CHAMPIONS_LEAGUE, championsLeaguePlan, cyclePlan, findCycleChampionships, validateCycleConfig,
} from '@/lib/csfmmph/cycle';
import { buildPhaseFixtures, initialEntries, qualifiedEntries, type PhaseEntryInput } from '@/lib/csfmmph/engine';
import { isFormatKind, legacyPlan, type FormatPlanPhase } from '@/lib/csfmmph/formats';
import { ensureEditionCalendars, ensureSeasonCalendar } from '@/server/csfmmph/auto-season';
import { ensureSupercupEdition } from '@/server/csfmmph/specials';
import { csfServerClient } from '@/server/csfmmph/client';
import { syncParticipationClubLogoSilently } from '@/server/csfmmph/club-logo';
import { activeEngagement, engagementMessage, principalLeagueConflict } from '@/server/csfmmph/eligibility';
import { getCsfSession } from '@/server/csfmmph/session';

function back(path: string, key: 'ok' | 'error', message?: string): never {
  stop(path, key, message);
}

function message(error: { message?: string } | null, fallback: string) {
  const text = error?.message?.replace(/^CSFMMPH:\s*/i, '') ?? '';
  if (/could not find (the )?function|function .* does not exist/i.test(text)) {
    return 'Base de données en retard : la migration CSFMMPH n’est pas appliquée.';
  }
  return text || fallback;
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
  return runAction(async () => {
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
  });
}

export async function createFormatPlanAction(formData: FormData) {
  return runAction(async () => {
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
  });
}

type CycleChampionship = {
  id: string;
  name: string;
  slug?: string | null;
  kind?: string | null;
};

type CyclePlanLike = {
  legacy_kind?: string;
  phases: Array<{ double_round?: boolean | null }>;
  [key: string]: unknown;
};

async function cycleFormatVersion(
  supabase: Awaited<ReturnType<typeof csfServerClient>>,
  name: string,
  plan: CyclePlanLike,
) {
  const { data: formats } = await supabase
    .from('csf_championship_formats')
    .select('id')
    .eq('name', name)
    .limit(1);
  let formatId = formats?.[0]?.id as string | undefined;
  if (!formatId) {
    const legacyKind = plan.legacy_kind
      ?? (plan.phases[0]?.double_round === false ? 'league_single' : 'league_double');
    const { data, error } = await supabase.rpc('csf_create_format', {
      p_name: name,
      p_kind: legacyKind,
      p_settings: plan,
      p_description: 'Format généré par le cycle de saison CSFMMPH.',
    });
    if (error) throw new Error(message(error, 'Création du format impossible.'));
    formatId = data as string;
  }
  const { data: versions, error } = await supabase
    .from('csf_format_versions')
    .select('id')
    .eq('format_id', formatId)
    .order('version', { ascending: false })
    .limit(1);
  if (error || !versions?.[0]?.id) throw new Error(message(error, 'Version de format introuvable.'));
  return versions[0].id as string;
}

async function createCycleSeason(
  supabase: Awaited<ReturnType<typeof csfServerClient>>,
  championshipId: string,
  label: string,
  formatVersionId: string,
  plan: CyclePlanLike,
  capacity: number,
) {
  const { data: existing } = await supabase
    .from('csf_seasons')
    .select('id')
    .eq('championship_id', championshipId)
    .eq('label', label)
    .maybeSingle();
  if (existing?.id) return existing.id as string;

  const { data, error } = await supabase.rpc('csf_create_season_v2', {
    p_championship_id: championshipId,
    p_label: label,
    p_format_version_id: formatVersionId,
    p_start_date: null,
    p_end_date: null,
    p_edition_no: label,
    p_plan: plan,
    p_registration: {
      min_participants: 2,
      max_participants: capacity,
      waitlist_enabled: true,
      team_selection_enabled: false,
      allow_duplicate_clubs: false,
      auto_accept_applications: false,
      requires_approval: true,
      notes: `Cycle ${label}`,
    },
  });
  if (error || !data) throw new Error(message(error, 'Création de la saison impossible.'));
  const seasonId = data as string;
  const { error: openError } = await supabase.rpc('csf_open_season_registration', { p_season_id: seasonId });
  if (openError) throw new Error(message(openError, 'Ouverture des inscriptions impossible.'));
  return seasonId;
}

/**
 * Un championnat principal garde ses équipes d'une saison à l'autre : les
 * players et leurs clubs sont repris tels quels. Seul un ADM principal peut
 * ensuite remplacer quelqu'un (`csf_replace_participant`).
 */
async function copyPreviousParticipants(
  supabase: Awaited<ReturnType<typeof csfServerClient>>,
  championshipId: string,
  seasonId: string,
  capacity: number,
) {
  const { data: target } = await supabase.from('csf_seasons').select('status').eq('id', seasonId).maybeSingle();
  if (!target || !['draft', 'registration'].includes(target.status as string)) return;
  const { data: previous } = await supabase
    .from('csf_seasons')
    .select('id')
    .eq('championship_id', championshipId)
    .neq('id', seasonId)
    .order('created_at', { ascending: false })
    .limit(1);
  const previousId = previous?.[0]?.id as string | undefined;
  if (!previousId) return;
  const { data: participations } = await supabase
    .from('csf_participations')
    .select('member_id, club_id')
    .eq('season_id', previousId)
    .eq('status', 'active');
  const previousRows = (participations ?? []) as Array<{ member_id: string; club_id: string | null }>;
  if (previousRows.length === 0) return;
  const memberIds = previousRows.map((row) => row.member_id).slice(0, capacity);
  const { error } = await supabase.rpc('csf_set_participants', { p_season_id: seasonId, p_member_ids: memberIds });
  if (error) throw new Error(message(error, 'Reprise des participants impossible.'));

  const clubByMember = new Map(previousRows.map((row) => [row.member_id, row.club_id]));
  const { data: created } = await supabase
    .from('csf_participations')
    .select('id, member_id')
    .eq('season_id', seasonId)
    .eq('status', 'active');
  for (const row of (created ?? []) as Array<{ id: string; member_id: string }>) {
    const clubId = clubByMember.get(row.member_id);
    if (!clubId) continue;
    await supabase.rpc('csf_set_participation_club', {
      p_participation_id: row.id,
      p_club_id: clubId,
      p_reason: 'Reconduction du club',
    });
    await syncParticipationClubLogoSilently(row.id);
  }
}

async function disableCycleRules(
  supabase: Awaited<ReturnType<typeof csfServerClient>>,
  sourceId: string,
  targetId: string,
  reason: string,
) {
  const { data: rules } = await supabase
    .from('csf_championship_qualification_rules')
    .select('id')
    .eq('source_championship_id', sourceId)
    .eq('target_championship_id', targetId)
    .eq('active', true);
  for (const rule of rules ?? []) {
    await supabase.rpc('csf_disable_qualification_rule', { p_id: rule.id, p_reason: reason });
  }
}

async function saveCycleRule(
  supabase: Awaited<ReturnType<typeof csfServerClient>>,
  sourceId: string,
  from: number,
  to: number,
  type: 'direct' | 'playoff',
  targetId: string,
  phaseCode: string | null,
  priority: number,
  label: string,
) {
  const { data: activeRules } = await supabase
    .from('csf_championship_qualification_rules')
    .select('id, position_from, position_to, qualification_type')
    .eq('source_championship_id', sourceId)
    .eq('target_championship_id', targetId)
    .eq('active', true);
  for (const rule of activeRules ?? []) {
    if (rule.position_from === from && rule.position_to === to && rule.qualification_type === type) continue;
    await supabase.rpc('csf_disable_qualification_rule', {
      p_id: rule.id,
      p_reason: `Cycle ${label} : remplacement de la règle de qualification`,
    });
  }
  const { data: existing } = await supabase
    .from('csf_championship_qualification_rules')
    .select('id')
    .eq('source_championship_id', sourceId)
    .eq('position_from', from)
    .eq('position_to', to)
    .eq('qualification_type', type)
    .eq('target_championship_id', targetId)
    .maybeSingle();
  const { error } = await supabase.rpc('csf_save_qualification_rule', {
    p_id: existing?.id ?? null,
    p_source_championship_id: sourceId,
    p_position_from: from,
    p_position_to: to,
    p_type: type,
    p_target_championship_id: targetId,
    p_target_phase_code: phaseCode,
    p_priority: priority,
    p_active: true,
    p_notes: `Cycle ${label}`,
  });
  if (error) throw new Error(message(error, 'Règle de qualification impossible.'));
}

export async function createSeasonCycleAction(formData: FormData) {
  return runAction(async () => {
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
    const [{ data: championships }, { data: labelSeasons }] = await Promise.all([
      supabase.from('csf_championships').select('id, name, slug, kind'),
      supabase.from('csf_seasons').select('id, status').eq('edition_no', label),
    ]);
    if ((labelSeasons ?? []).length > 0 && (labelSeasons ?? []).every((season) => season.status === 'archived')) {
      back('/csfmmph/admin/season', 'error', 'Cette saison est terminée. Choisissez un nouveau nom.');
    }
    const found = findCycleChampionships((championships ?? []) as CycleChampionship[]);
    const { main, championsLeague } = found;
    if (main.length < 1) back('/csfmmph/admin/season', 'error', 'Créez au moins un championnat de type Ligue.');
    if (!championsLeague) back('/csfmmph/admin/season', 'error', 'Créez une Ligue des Champions (nom contenant « Champions »).');

    let barrage = found.barrage;
    if (playoff > 0 && !barrage) {
      const { data: created, error } = await supabase.rpc('csf_create_championship', {
        p_slug: BARRAGE.slug,
        p_name: BARRAGE.name,
        p_description: 'Play-in de la Ligue des Champions : les 4 premiers rejoignent la phase de groupes.',
        p_short_name: 'Barrage LdC',
      });
      if (error || !created) back('/csfmmph/admin/season', 'error', message(error, 'Création du barrage impossible.'));
      barrage = { id: created as string, name: BARRAGE.name, slug: BARRAGE.slug, kind: 'league' };
    }

    const championshipNames = new Map((championships ?? []).map((row) => [row.id as string, row.name as string]));
    const openSeasonIds = [
      ...main.map((championship) => championship.id),
      championsLeague.id,
      ...(barrage ? [barrage.id] : []),
    ];
    const { data: priorSeasons } = await supabase
      .from('csf_seasons')
      .select('id, championship_id, edition_no')
      .in('championship_id', openSeasonIds)
      .neq('status', 'archived');
    if ((priorSeasons ?? []).length > 0) {
      const { data: pending } = await supabase
        .from('csf_matches')
        .select('season_id')
        .in('season_id', (priorSeasons ?? []).map((season) => season.id as string))
        .not('status', 'in', '("validated","forfeit","cancelled")')
        .limit(1);
      if ((pending ?? []).length > 0) {
        const season = (priorSeasons ?? []).find((row) => row.id === pending?.[0]?.season_id);
        const name = season ? championshipNames.get(season.championship_id as string) : null;
        back('/csfmmph/admin/season', 'error', `Des matchs restent ouverts dans ${name ?? 'un championnat'}. Validez-les avant d’ouvrir la saison suivante.`);
      }
    }

    try {
      // La Supercoupe de l'édition qui s'achève ouvre la nouvelle : elle se joue
      // avant la première journée des championnats principaux.
      await ensureSupercupEdition();

      const domesticPlan = cyclePlan('league_double');
      const domesticVersion = await cycleFormatVersion(supabase, `Cycle ${label} · Championnat`, domesticPlan);
      for (const championship of main) {
        const seasonId = await createCycleSeason(supabase, championship.id, label, domesticVersion, domesticPlan, capacity);
        await copyPreviousParticipants(supabase, championship.id, seasonId, capacity);
      }

      const clPlan = championsLeaguePlan();
      const clVersion = await cycleFormatVersion(supabase, `Cycle ${label} · Ligue des Champions`, clPlan);
      const clCapacity = main.length * direct + (playoff > 0 ? BARRAGE.qualifiers : 0);
      if (clCapacity !== CHAMPIONS_LEAGUE.teams) {
        back(
          '/csfmmph/admin/season',
          'error',
          `La Ligue des Champions exige ${CHAMPIONS_LEAGUE.teams} qualifiés : ${main.length} ligues × ${direct} directs`
            + ` + ${playoff > 0 ? BARRAGE.qualifiers : 0} barragistes = ${clCapacity}.`,
        );
      }
      // La LdC d'une édition se remplit avec les qualifiés de la précédente :
      // sans qualifié en attente (première édition), elle n'est pas créée.
      const { count: pendingQualifiers } = await supabase
        .from('csf_qualifications')
        .select('id', { count: 'exact', head: true })
        .eq('target_championship_id', championsLeague.id)
        .in('status', ['pending', 'waitlisted']);
      let clSeason: string | null = null;
      let placedQualifiers = 0;
      if ((pendingQualifiers ?? 0) > 0) {
        clSeason = await createCycleSeason(supabase, championsLeague.id, label, clVersion, clPlan, clCapacity);
        const { data: placed, error } = await supabase.rpc('csf_place_pending_qualifications', {
          p_target_season_id: clSeason,
        });
        if (error) throw new Error(message(error, 'Placement des qualifiés impossible.'));
        placedQualifiers = (placed as number | null) ?? 0;
      }

      let barrageSeason: string | null = null;
      if (barrage && playoff > 0) {
        const barrageFormat = cyclePlan('league_single');
        const barrageVersion = await cycleFormatVersion(supabase, `Cycle ${label} · Barrage LdC`, barrageFormat);
        barrageSeason = await createCycleSeason(
          supabase, barrage.id, label, barrageVersion, barrageFormat, BARRAGE.teams,
        );
      }

      for (const championship of main) {
        if (direct > 0) {
          await saveCycleRule(supabase, championship.id, 1, direct, 'direct', championsLeague.id, null, 10, label);
        }
        if (playoff > 0 && barrage) {
          // Le barrage est une compétition à part : ses 4 premiers entrent en LdC.
          await disableCycleRules(supabase, championship.id, championsLeague.id, `Cycle ${label} : barrage séparé`);
          await saveCycleRule(supabase, championship.id, direct + 1, direct + playoff, 'direct', barrage.id, null, 20, label);
        }
      }
      if (barrage && playoff > 0) {
        await saveCycleRule(supabase, barrage.id, 1, BARRAGE.qualifiers, 'direct', championsLeague.id, null, 5, label);
      }

      const previousEditions = [...new Set(
        (priorSeasons ?? [])
          .map((season) => season.edition_no as string | null)
          .filter((edition): edition is string => Boolean(edition) && edition !== label),
      )];
      for (const edition of previousEditions) await ensureEditionCalendars(supabase, edition);
      const launched = await ensureEditionCalendars(supabase, label);

      // Cérémonie de l'édition qui s'achève : ses matchs sont tous validés (le
      // contrôle ci-dessus l'exige), les distinctions CSFMMPH peuvent donc être
      // gravées. Idempotent : rejouer l'action ne duplique rien.
      const { data: editionRows } = await supabase
        .from('csf_seasons')
        .select('edition_no')
        .in('championship_id', openSeasonIds)
        .not('edition_no', 'is', null)
        .neq('edition_no', label);
      const editionsToAward = [...new Set(
        (editionRows ?? [])
          .map((row) => row.edition_no as string | null)
          .filter((edition): edition is string => Boolean(edition)),
      )];
      let ceremonies = 0;
      let ceremonyError: string | null = null;
      for (const edition of editionsToAward) {
        const { error } = await supabase.rpc('csf_award_edition_honours', { p_edition_no: edition });
        if (error) ceremonyError = error.message;
        else ceremonies += 1;
      }

      revalidatePath('/csfmmph/admin');
      revalidatePath('/csfmmph/admin/season');
      revalidatePath('/csfmmph/championships');
      revalidatePath('/csfmmph/trophies');
      revalidatePath('/csfmmph/records');
      revalidatePath('/csfmmph/ballon-dor');
      const clNote = clSeason
        ? ` Ligue des Champions : ${placedQualifiers}/${clCapacity} qualifiés placés.`
        : ' Ligue des Champions : aucun qualifié en attente, elle s’ouvrira avec les qualifiés de cette saison.';
      const ceremonyNote = ceremonies > 0
        ? ` ${ceremonies} cérémonie${ceremonies > 1 ? 's' : ''} de palmarès publiée${ceremonies > 1 ? 's' : ''}.`
        : ceremonyError
          ? ` Cérémonie non publiée : ${ceremonyError}`
          : '';
      back(
        '/csfmmph/admin/season',
        'ok',
        (launched > 0
          ? `${label} créée. ${launched} championnat(s) complet(s) : calendrier généré automatiquement.${clNote}`
          : `${label} créée. Les inscriptions restent ouvertes jusqu’à l’effectif complet.${clNote}${barrageSeason ? ' Barrage prêt.' : ''}`)
          + ceremonyNote,
      );
    } catch (error) {
      back('/csfmmph/admin/season', 'error', error instanceof Error ? error.message : 'Création de la saison impossible.');
    }
  });
}

export async function createSeasonV2Action(formData: FormData) {
  return runAction(async () => {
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
  });
}

export async function updateRegistrationAction(formData: FormData) {
  return runAction(async () => {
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
  });
}

export async function saveClubAction(formData: FormData) {
  return runAction(async () => {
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
  });
}

export async function fillSeasonClubsAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, season } = await seasonAccess(seasonId);
    const { data, error } = await supabase.rpc('csf_fill_season_clubs', { p_season_id: seasonId });
    if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Clubs non repris.'));
    const count = Number(data ?? 0);
    revalidatePath(`/csfmmph/competitions/${seasonId}`);
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    back(
      `/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`,
      'ok',
      count > 0 ? `${count} club(s) repris dans le catalogue.` : 'Aucun club à reprendre : choisissez-les dans la liste.',
    );
  });
}

export async function setSeasonClubsAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, season } = await seasonAccess(seasonId);
    const ids = formData.getAll('clubIds').map(String).filter(Boolean);
    const { error } = await supabase.rpc('csf_set_season_clubs', { p_season_id: seasonId, p_club_ids: ids });
    if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Clubs non enregistrés.'));
    back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'ok', `${ids.length} club(s) autorisé(s).`);
  });
}

export async function submitApplicationAction(formData: FormData) {
  return runAction(async () => {
    const session = await getCsfSession();
    if (!session) redirect('/csfmmph/login');
    const seasonId = String(formData.get('seasonId') ?? '');
    const requested = String(formData.get('next') ?? '');
    const target = requested.startsWith('/csfmmph/') ? requested : `/csfmmph/seasons/${seasonId}`;
    const supabase = await csfServerClient();
    const engagement = await activeEngagement(supabase, seasonId, session.member.id);
    if (engagement) back(target, 'error', engagementMessage(engagement));
    const { error } = await supabase.rpc('csf_submit_application', {
      p_season_id: seasonId,
      p_club_id: String(formData.get('clubId') ?? '') || null,
      p_message: String(formData.get('message') ?? '') || null,
    });
    if (error) back(target, 'error', message(error, 'Candidature impossible.'));
    await ensureSeasonCalendar(supabase, seasonId);
    revalidatePath('/csfmmph/dashboard');
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    revalidatePath(target);
    back(target, 'ok', 'Candidature enregistrée.');
  });
}

export async function decideApplicationAction(formData: FormData) {
  return runAction(async () => {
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
    if (String(formData.get('decision') ?? '') === 'accepted') {
      const { data: application } = await supabase
        .from('csf_season_applications')
        .select('season_id')
        .eq('id', applicationId)
        .maybeSingle();
      if (application?.season_id) {
        const { data: participation } = await supabase
          .from('csf_participations')
          .select('id')
          .eq('application_id', applicationId)
          .eq('status', 'active')
          .maybeSingle();
        if (participation?.id) await syncParticipationClubLogoSilently(String(participation.id));
        await ensureSeasonCalendar(supabase, application.season_id as string);
      }
    }
    revalidatePath('/csfmmph/admin/applications');
    revalidatePath('/csfmmph/dashboard');
    back('/csfmmph/admin/applications', 'ok', 'Candidature traitée.');
  });
}

export async function withdrawApplicationAction(formData: FormData) {
  return runAction(async () => {
    await getCsfSession();
    const requested = String(formData.get('next') ?? '');
    const target = requested.startsWith('/csfmmph/') ? requested : '/csfmmph/dashboard';
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_withdraw_application', {
      p_application_id: String(formData.get('applicationId') ?? ''),
      p_reason: String(formData.get('reason') ?? '') || null,
    });
    if (error) back(target, 'error', message(error, 'Retrait impossible.'));
    revalidatePath('/csfmmph/dashboard');
    revalidatePath(target);
    back(target, 'ok', 'Candidature retirée.');
  });
}

export async function addParticipantAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, season } = await seasonAccess(seasonId);
    const memberId = String(formData.get('memberId') ?? '');
    const clubId = String(formData.get('clubId') ?? '') || null;
    const conflict = await principalLeagueConflict(supabase, seasonId, memberId);
    if (conflict) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', conflict);
    const { error } = await supabase.rpc('csf_add_participant_manual', {
      p_season_id: seasonId,
      p_member_id: memberId,
      p_club_id: clubId,
      p_display_name: String(formData.get('displayName') ?? '') || null,
    });
    if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Inscription impossible.'));
    if (clubId) {
      const { data: participation } = await supabase
        .from('csf_participations')
        .select('id')
        .eq('season_id', seasonId)
        .eq('member_id', memberId)
        .eq('status', 'active')
        .maybeSingle();
      if (participation?.id) await syncParticipationClubLogoSilently(String(participation.id));
    }
    await ensureSeasonCalendar(supabase, seasonId);
    back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'ok', 'Participant ajouté.');
  });
}

export async function removeParticipantAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, season } = await seasonAccess(seasonId);
    const { error } = await supabase.rpc('csf_remove_participant_v2', {
      p_participation_id: String(formData.get('participationId') ?? ''),
      p_reason: String(formData.get('reason') ?? 'Retrait administratif'),
    });
    if (error) back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'error', message(error, 'Retrait impossible.'));
    back(`/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`, 'ok', 'Participant retiré.');
  });
}

export async function replaceParticipantAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const { session, supabase, season } = await seasonAccess(seasonId);
    const target = `/csfmmph/admin/championships/${season.championship_id}?season=${seasonId}`;
    if (!session.isPrincipal) back(target, 'error', 'Le remplacement d’un player est réservé aux ADM principaux.');
    const memberId = String(formData.get('memberId') ?? '');
    if (!memberId) back(target, 'error', 'Choisissez le player entrant.');
    const conflict = await principalLeagueConflict(supabase, seasonId, memberId);
    if (conflict) back(target, 'error', conflict);
    const { error } = await supabase.rpc('csf_replace_participant', {
      p_participation_id: String(formData.get('participationId') ?? ''),
      p_member_id: memberId,
      p_reason: String(formData.get('reason') ?? '') || null,
    });
    if (error) back(target, 'error', message(error, 'Remplacement impossible.'));
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    revalidatePath('/csfmmph/players');
    back(target, 'ok', 'Player remplacé : l’équipe conserve son club, son logo et ses statistiques.');
  });
}

export async function generatePhaseAction(formData: FormData) {
  return runAction(async () => {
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
  });
}

export async function saveQualificationRuleAction(formData: FormData) {
  return runAction(async () => {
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
  });
}

export async function placePendingQualificationsAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('targetSeasonId') ?? '');
    const season = await seasonAccess(seasonId);
    const { supabase } = season;
    const { data, error } = await supabase.rpc('csf_place_pending_qualifications', { p_target_season_id: seasonId });
    if (error) back(`/csfmmph/admin/championships/${season.season.championship_id}?season=${seasonId}`, 'error', message(error, 'Placement impossible.'));
    await ensureSeasonCalendar(supabase, seasonId);
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    back(`/csfmmph/admin/championships/${season.season.championship_id}?season=${seasonId}`, 'ok', `${data ?? 0} qualification(s) placée(s).`);
  });
}

export async function scheduleMatchAction(formData: FormData) {
  return runAction(async () => {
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
  });
}

export async function exceptionCorrectionAction(formData: FormData) {
  return runAction(async () => {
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
  });
}

export async function setParticipationClubAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const access = await seasonAccess(seasonId);
    const { supabase } = access;
    const participationId = String(formData.get('participationId') ?? '');
    const clubId = String(formData.get('clubId') ?? '') || null;
    const { error } = await supabase.rpc('csf_set_participation_club', {
      p_participation_id: participationId,
      p_club_id: clubId,
    });
    if (error) back(`/csfmmph/admin/championships/${access.season.championship_id}?season=${seasonId}`, 'error', message(error, 'Affectation du club impossible.'));
    if (clubId) await syncParticipationClubLogoSilently(participationId);
    back(`/csfmmph/admin/championships/${access.season.championship_id}?season=${seasonId}`, 'ok', 'Club de participation mis à jour.');
  });
}
