'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { runAction, stop } from '@/lib/csfmmph/action-result';
import { settingsFixtureKind } from '@/lib/csfmmph/cycle';
import { groupKnockoutFixtures, type GroupResultInput } from '@/lib/csfmmph/fixtures';
import { groupPhaseConfig, knockoutTwoLegged, type FormatPlan } from '@/lib/csfmmph/formats';
import { participantsAddedSinceRender } from '@/lib/csfmmph/participant-sync';
import { csfServerClient } from '@/server/csfmmph/client';
import { revalidateRankings } from '@/server/csfmmph/revalidate';
import { calendarFeedback, ensureKnockoutSeeding, ensureOpenEditionCalendars, ensureSeasonCalendar } from '@/server/csfmmph/auto-season';
import { principalLeagueConflicts } from '@/server/csfmmph/eligibility';
import { scheduleBallonDorAutomation } from '@/server/csfmmph/ballon-dor-kick';
import { awardEditionHonoursForSeason } from '@/server/csfmmph/edition-awards';
import { scheduleCsfPushDispatch } from '@/server/csfmmph/push-kick';
import {
  canManageChampionship,
  getCsfSession,
  requireCsfMember,
  requireCsfPrincipal,
  requireCsfStaff,
} from '@/server/csfmmph/session';

function back(path: string, key: 'ok' | 'error', message?: string): never {
  stop(path, key, message);
}

function errorMessage(error: { message?: string } | null, fallback: string) {
  const message = error?.message?.replace(/^CSFMMPH:\s*/i, '') ?? '';
  if (/could not find the function|function .* does not exist/i.test(message)) {
    return 'Base de données en retard : la migration CSFMMPH n’est pas appliquée.';
  }
  return message || fallback;
}

function adminReturnPath(formData: FormData) {
  const value = String(formData.get('redirectTo') ?? '');
  return value.startsWith('/csfmmph/admin') ? value : '/csfmmph/admin';
}

async function seasonAccess(seasonId: string) {
  const session = await getCsfSession();
  if (!session) redirect('/csfmmph/login');
  const supabase = await csfServerClient();
  const { data } = await supabase
    .from('csf_seasons')
    .select('id, championship_id')
    .eq('id', seasonId)
    .maybeSingle();
  if (!data || !canManageChampionship(session, data.championship_id)) {
    back('/csfmmph/dashboard', 'error', 'Droits insuffisants sur cette saison.');
  }
  return { session, supabase, championshipId: data.championship_id as string };
}

async function autoCloseSeason(supabase: Awaited<ReturnType<typeof csfServerClient>>, seasonId: string) {
  const { data: closed } = await supabase.rpc('csf_auto_close_if_complete', { p_season_id: seasonId });
  if (closed !== true) return;
  await awardEditionHonoursForSeason(seasonId);
  await ensureOpenEditionCalendars(supabase);
  scheduleBallonDorAutomation();
  revalidatePath('/csfmmph/records');
  revalidatePath('/csfmmph/hall-of-fame');
}

export async function createChampionshipAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_create_championship', {
      p_slug: String(formData.get('slug') ?? ''),
      p_name: String(formData.get('name') ?? ''),
      p_description: String(formData.get('description') ?? '') || null,
      p_short_name: String(formData.get('shortName') ?? '') || null,
    });
    if (error) back('/csfmmph/admin', 'error', errorMessage(error, 'Création impossible.'));
    revalidatePath('/csfmmph/admin');
    revalidatePath('/csfmmph/championships');
    back('/csfmmph/admin', 'ok', 'Championnat créé.');
  });
}

export async function createFormatAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const supabase = await csfServerClient();
    const kind = String(formData.get('kind') ?? 'league_single');
    const settings: Record<string, unknown> = {
      points_win: Number(formData.get('pointsWin') ?? 3),
      points_draw: Number(formData.get('pointsDraw') ?? 1),
      points_loss: Number(formData.get('pointsLoss') ?? 0),
      forfeit_score: Number(formData.get('forfeitScore') ?? 3),
      tiebreakers: ['points', 'h2h', 'goal_diff', 'goals_for', 'wins'],
    };
    if (kind === 'knockout_single') settings.allow_byes = formData.get('allowByes') === 'on';
    if (kind === 'groups' || kind === 'groups_knockout') {
      settings.groups = Number(formData.get('groups') ?? 2);
      settings.qualifiers_per_group = Number(formData.get('qualifiers') ?? 2);
    }

    const { error } = await supabase.rpc('csf_create_format', {
      p_name: String(formData.get('name') ?? ''),
      p_kind: kind,
      p_settings: settings,
      p_description: String(formData.get('description') ?? '') || null,
    });
    if (error) back('/csfmmph/admin', 'error', errorMessage(error, 'Création du format impossible.'));
    revalidatePath('/csfmmph/admin');
    back('/csfmmph/admin', 'ok', 'Format créé.');
  });
}

export async function createSeasonAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_create_season', {
      p_championship_id: String(formData.get('championshipId') ?? ''),
      p_label: String(formData.get('label') ?? ''),
      p_format_version_id: String(formData.get('formatVersionId') ?? ''),
      p_start_date: String(formData.get('startDate') ?? '') || null,
      p_end_date: String(formData.get('endDate') ?? '') || null,
    });
    if (error) back('/csfmmph/admin', 'error', errorMessage(error, 'Création de la saison impossible.'));
    revalidatePath('/csfmmph/admin');
    back('/csfmmph/admin', 'ok', 'Saison créée.');
  });
}

export async function setParticipantsAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, championshipId } = await seasonAccess(seasonId);
    const memberIds = formData.getAll('memberIds').map(String).filter(Boolean);
    const renderedIds = String(formData.get('renderedMemberIds') ?? '').split(',').filter(Boolean);
    const { data: current } = await supabase
      .from('csf_participations')
      .select('member_id')
      .eq('season_id', seasonId)
      .eq('status', 'active');
    const currentIds = (current ?? []).map((row) => row.member_id as string);
    const addedSinceRender = participantsAddedSinceRender(currentIds, renderedIds);
    if (addedSinceRender.length > 0) {
      back(
        `/csfmmph/admin/championships/${championshipId}?season=${seasonId}`,
        'error',
        `${addedSinceRender.length} participant(s) ont été ajoutés depuis l’ouverture de cette page. Rechargez la page avant d’enregistrer pour ne pas les retirer.`,
      );
    }
    const alreadyIn = new Set(currentIds);
    const conflicts = await principalLeagueConflicts(
      supabase,
      seasonId,
      memberIds.filter((memberId) => !alreadyIn.has(memberId)),
    );
    if (conflicts.size > 0) back(`/csfmmph/admin/championships/${championshipId}?season=${seasonId}`, 'error', [...conflicts.values()][0]);
    const { error } = await supabase.rpc('csf_sync_participants', {
      p_season_id: seasonId,
      p_member_ids: memberIds,
    });
    if (error) back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(error, 'Ajout impossible.'));
    const calendar = await ensureSeasonCalendar(supabase, seasonId);
    const feedback = calendarFeedback(calendar, memberIds.length);
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    revalidatePath(`/csfmmph/admin/championships/${championshipId}`);
    back(`/csfmmph/admin/championships/${championshipId}`, feedback.tone, feedback.message);
  });
}

export async function submitResultAction(formData: FormData) {
  return runAction(async () => {
    const matchId = String(formData.get('matchId') ?? '');
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, championshipId } = await seasonAccess(seasonId);
    const scores = {
      p_match_id: matchId,
      p_home_score: Number(formData.get('homeScore') ?? 0),
      p_away_score: Number(formData.get('awayScore') ?? 0),
      p_home_penalties: formData.get('homePenalties') ? Number(formData.get('homePenalties')) : null,
      p_away_penalties: formData.get('awayPenalties') ? Number(formData.get('awayPenalties')) : null,
    };

    if (String(formData.get('intent') ?? '') === 'live') {
      const { error } = await supabase.rpc('csf_save_live_result', scores);
      if (error) back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(error, 'Saisie impossible.'));
      revalidatePath(`/csfmmph/seasons/${seasonId}`);
      back(`/csfmmph/admin/championships/${championshipId}`, 'ok', 'Score enregistré : match ouvert, à terminer.');
    }

    const { error } = await supabase.rpc('csf_submit_result_v2', scores);
    if (error) back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(error, 'Saisie impossible.'));
    const { error: validateError } = await supabase.rpc('csf_validate_result_v2', { p_match_id: matchId });
    if (validateError) back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(validateError, 'Validation impossible.'));
    const { data: match } = await supabase.from('csf_matches').select('phase_id').eq('id', matchId).maybeSingle();
    if (match?.phase_id) {
      await supabase.rpc('csf_mark_phase_complete', { p_phase_id: match.phase_id });
    }
    await ensureKnockoutSeeding(supabase, seasonId);
    await supabase.rpc('csf_refresh_closure_readiness', { p_season_id: seasonId });
    await autoCloseSeason(supabase, seasonId);
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    revalidateRankings();
    back(`/csfmmph/admin/championships/${championshipId}`, 'ok', 'Résultat terminé et classement actualisé.');
  });
}

export async function validateResultAction(formData: FormData) {
  return runAction(async () => {
    const matchId = String(formData.get('matchId') ?? '');
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, championshipId } = await seasonAccess(seasonId);
    const { error } = await supabase.rpc('csf_validate_result_v2', { p_match_id: matchId });
    if (error) back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(error, 'Validation impossible.'));
    const { data: match } = await supabase.from('csf_matches').select('phase_id').eq('id', matchId).maybeSingle();
    if (match?.phase_id) {
      await supabase.rpc('csf_mark_phase_complete', { p_phase_id: match.phase_id });
    }
    await ensureKnockoutSeeding(supabase, seasonId);
    await supabase.rpc('csf_refresh_closure_readiness', { p_season_id: seasonId });
    await autoCloseSeason(supabase, seasonId);
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    revalidateRankings();
    scheduleCsfPushDispatch();
    back(`/csfmmph/admin/championships/${championshipId}`, 'ok', 'Résultat validé et classement actualisé.');
  });
}

export async function declareForfeitAction(formData: FormData) {
  return runAction(async () => {
    const matchId = String(formData.get('matchId') ?? '');
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, championshipId } = await seasonAccess(seasonId);
    const { error } = await supabase.rpc('csf_declare_forfeit_v2', {
      p_match_id: matchId,
      p_winner_participation_id: String(formData.get('winnerId') ?? ''),
      p_reason: String(formData.get('reason') ?? ''),
    });
    if (error) back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(error, 'Forfait impossible.'));
    await ensureKnockoutSeeding(supabase, seasonId);
    await autoCloseSeason(supabase, seasonId);
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    back(`/csfmmph/admin/championships/${championshipId}`, 'ok', 'Forfait enregistré.');
  });
}

export async function grantRoleAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const returnTo = adminReturnPath(formData);
    const supabase = await csfServerClient();
    const role = String(formData.get('role') ?? 'council');
    const championshipId = String(formData.get('championshipId') ?? '').trim();
    const { error } = await supabase.rpc('csf_grant_role', {
      p_member_id: String(formData.get('memberId') ?? ''),
      p_role: role,
      p_championship_id: role === 'championship' && championshipId ? championshipId : null,
      p_note: String(formData.get('note') ?? '') || null,
    });
    if (error) back(returnTo, 'error', errorMessage(error, 'Nomination impossible.'));
    revalidatePath('/csfmmph/admin');
    revalidatePath('/csfmmph/admin/admins');
    back(returnTo, 'ok', 'Nomination enregistrée.');
  });
}

export async function revokeRoleAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const returnTo = adminReturnPath(formData);
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_revoke_role', {
      p_assignment_id: String(formData.get('assignmentId') ?? ''),
      p_reason: String(formData.get('reason') ?? ''),
    });
    if (error) back(returnTo, 'error', errorMessage(error, 'Révocation impossible.'));
    revalidatePath('/csfmmph/admin');
    revalidatePath('/csfmmph/admin/admins');
    back(returnTo, 'ok', 'Nomination révoquée.');
  });
}

export async function saveAnnouncementAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfStaff();
    const returnTo = adminReturnPath(formData);
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_save_announcement', {
      p_id: String(formData.get('id') ?? '') || null,
      p_slug: String(formData.get('slug') ?? ''),
      p_title: String(formData.get('title') ?? ''),
      p_excerpt: String(formData.get('excerpt') ?? '') || null,
      p_body: String(formData.get('body') ?? ''),
      p_category: String(formData.get('category') ?? 'official'),
      p_status: String(formData.get('status') ?? 'draft'),
      p_image_path: null,
    });
    if (error) back(returnTo, 'error', errorMessage(error, 'Publication impossible.'));
    revalidatePath('/csfmmph/news');
    revalidatePath('/csfmmph/admin/announcements');
    scheduleCsfPushDispatch();
    back(returnTo, 'ok', 'Publication enregistrée.');
  });
}

export async function inductHallOfFameAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const returnTo = adminReturnPath(formData);
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_induct_hall_of_fame', {
      p_member_id: String(formData.get('memberId') ?? ''),
      p_category: String(formData.get('category') ?? 'Legende'),
      p_induction_year: Number(formData.get('year') ?? new Date().getFullYear()),
      p_justification: String(formData.get('justification') ?? ''),
    });
    if (error) back(returnTo, 'error', errorMessage(error, 'Intronisation impossible.'));
    revalidatePath('/csfmmph/hall-of-fame');
    revalidatePath('/csfmmph/admin/hall-of-fame');
    back(returnTo, 'ok', 'Membre intronisé au Hall of Fame.');
  });
}

export async function removeHallOfFameAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const returnTo = adminReturnPath(formData);
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_remove_hall_of_fame', {
      p_id: String(formData.get('id') ?? ''),
      p_reason: String(formData.get('reason') ?? ''),
    });
    if (error) back(returnTo, 'error', errorMessage(error, 'Retrait impossible.'));
    revalidatePath('/csfmmph/hall-of-fame');
    revalidatePath('/csfmmph/admin/hall-of-fame');
    back(returnTo, 'ok', 'Plaque retirée du Hall of Fame.');
  });
}

export async function updateProfileAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfMember();
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_update_profile', {
      p_full_name: String(formData.get('fullName') ?? ''),
      p_bio: String(formData.get('bio') ?? ''),
    });
    if (error) back('/csfmmph/profile', 'error', errorMessage(error, 'Mise à jour impossible.'));
    revalidatePath('/csfmmph/profile');
    back('/csfmmph/profile', 'ok', 'Profil mis à jour.');
  });
}

export async function changeNicknameAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfMember();
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_change_nickname', {
      p_new_nickname: String(formData.get('nickname') ?? ''),
      p_reason: String(formData.get('reason') ?? ''),
    });
    if (error) back('/csfmmph/profile', 'error', errorMessage(error, 'Changement impossible.'));
    revalidatePath('/csfmmph/profile');
    back('/csfmmph/profile', 'ok', 'Pseudonyme modifié. L’ancien est conservé dans l’historique.');
  });
}

export async function setAvatarAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfMember();
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_set_avatar', {
      p_path: String(formData.get('path') ?? ''),
    });
    if (error) back('/csfmmph/profile', 'error', errorMessage(error, 'Photo non enregistrée.'));
    revalidatePath('/csfmmph/profile');
    back('/csfmmph/profile', 'ok', 'Photo de profil mise à jour.');
  });
}

export async function openDisputeAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfMember();
    const matchId = String(formData.get('matchId') ?? '');
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_open_dispute', {
      p_match_id: matchId,
      p_reason: String(formData.get('reason') ?? ''),
    });
    if (error) back(`/csfmmph/matches/${matchId}`, 'error', errorMessage(error, 'Contestation impossible.'));
    revalidatePath(`/csfmmph/matches/${matchId}`);
    back(`/csfmmph/matches/${matchId}`, 'ok', 'Contestation ouverte.');
  });
}

export async function markNotificationReadAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfMember();
    const supabase = await csfServerClient();
    await supabase.rpc('csf_mark_notification_read', {
      p_id: String(formData.get('notificationId') ?? ''),
    });
    revalidatePath('/csfmmph/dashboard');
    back('/csfmmph/dashboard', 'ok', 'Notification marquée comme lue.');
  });
}

export async function correctResultAction(formData: FormData) {
  return runAction(async () => {
    const matchId = String(formData.get('matchId') ?? '');
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, championshipId } = await seasonAccess(seasonId);
    const { error } = await supabase.rpc('csf_correct_result_v2', {
      p_match_id: matchId,
      p_home_score: Number(formData.get('homeScore') ?? 0),
      p_away_score: Number(formData.get('awayScore') ?? 0),
      p_reason: String(formData.get('reason') ?? ''),
      p_home_penalties: formData.get('homePenalties') ? Number(formData.get('homePenalties')) : null,
      p_away_penalties: formData.get('awayPenalties') ? Number(formData.get('awayPenalties')) : null,
    });
    if (error) back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(error, 'Correction impossible.'));
    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    revalidateRankings();
    scheduleCsfPushDispatch();
    back(`/csfmmph/admin/championships/${championshipId}`, 'ok', 'Résultat corrigé et journalisé.');
  });
}

export async function seedKnockoutAction(formData: FormData) {
  return runAction(async () => {
    const seasonId = String(formData.get('seasonId') ?? '');
    const { supabase, championshipId } = await seasonAccess(seasonId);

    const [{ data: season }, { data: matchRows }] = await Promise.all([
      supabase.from('csf_seasons').select('settings_snapshot, status').eq('id', seasonId).maybeSingle(),
      supabase.from('csf_matches').select('*').eq('season_id', seasonId).eq('stage', 'group'),
    ]);

    const settings = (season?.settings_snapshot ?? {}) as Record<string, unknown>;
    const plan = settings as unknown as FormatPlan;
    const kind = settingsFixtureKind(settings);
    if (kind !== 'groups_knockout') {
      back(`/csfmmph/admin/championships/${championshipId}`, 'error', 'Ce format ne comporte pas de phase finale.');
    }
    const groupConfig = groupPhaseConfig(plan);

    const groupMatches = matchRows ?? [];
    if (groupMatches.length === 0) {
      back(`/csfmmph/admin/championships/${championshipId}`, 'error', 'Aucun match de groupe à qualifier.');
    }

    const pending = groupMatches.filter((match) => !['validated', 'forfeit'].includes(String(match.status)));
    if (pending.length > 0) {
      back(
        `/csfmmph/admin/championships/${championshipId}`,
        'error',
        `${pending.length} match(s) de groupe restent à valider.`,
      );
    }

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
    if (inputs.length !== groupMatches.length) {
      back(`/csfmmph/admin/championships/${championshipId}`, 'error', 'Résultats de groupe incomplets.');
    }

    let fixtures;
    try {
      fixtures = groupKnockoutFixtures(inputs, groupConfig.qualifiersPerGroup, {
        win: Number(settings.points_win ?? 3),
        draw: Number(settings.points_draw ?? 1),
        loss: Number(settings.points_loss ?? 0),
      }, groupConfig.bestThirds, { twoLegged: knockoutTwoLegged(plan) });
    } catch (error) {
      back(
        `/csfmmph/admin/championships/${championshipId}`,
        'error',
        error instanceof Error ? error.message : 'Tableau final invalide.',
      );
    }

    const { error } = await supabase.rpc('csf_add_knockout_fixtures', {
      p_season_id: seasonId,
      p_fixtures: fixtures,
    });
    if (error) {
      back(`/csfmmph/admin/championships/${championshipId}`, 'error', errorMessage(error, 'Génération du tableau impossible.'));
    }

    revalidatePath(`/csfmmph/seasons/${seasonId}`);
    back(`/csfmmph/admin/championships/${championshipId}`, 'ok', `${fixtures.length} match(s) de phase finale généré(s).`);
  });
}

export async function saveLegacyHonourAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const returnTo = adminReturnPath(formData);
    const supabase = await csfServerClient();
    const mode = String(formData.get('mode') ?? 'add') === 'set' ? 'set' : 'add';
    const { error } = await supabase.rpc(mode === 'set' ? 'csf_set_legacy_honour' : 'csf_add_legacy_honour', {
      p_member_id: String(formData.get('memberId') ?? ''),
      p_championship_id: String(formData.get('championshipId') ?? ''),
      p_trophy_code: String(formData.get('trophyCode') ?? ''),
      p_titles_count: Number(formData.get('titlesCount') ?? 1),
      p_period_label: String(formData.get('periodLabel') ?? ''),
      p_note: String(formData.get('note') ?? ''),
    });
    if (error) back(returnTo, 'error', errorMessage(error, 'Enregistrement impossible.'));
    revalidatePath('/csfmmph/admin/palmares');
    revalidatePath('/csfmmph/trophies');
    revalidatePath('/csfmmph/players/[code]', 'page');
    back(returnTo, 'ok', mode === 'set' ? 'Total du titre historique corrigé.' : 'Titre historique ajouté au palmarès.');
  });
}

export async function removeLegacyHonourAction(formData: FormData) {
  return runAction(async () => {
    await requireCsfPrincipal();
    const returnTo = adminReturnPath(formData);
    const supabase = await csfServerClient();
    const { error } = await supabase.rpc('csf_remove_legacy_honour', {
      p_honour_id: String(formData.get('honourId') ?? ''),
    });
    if (error) back(returnTo, 'error', errorMessage(error, 'Suppression impossible.'));
    revalidatePath('/csfmmph/admin/palmares');
    revalidatePath('/csfmmph/trophies');
    revalidatePath('/csfmmph/players/[code]', 'page');
    back(returnTo, 'ok', 'Titre historique supprimé.');
  });
}
