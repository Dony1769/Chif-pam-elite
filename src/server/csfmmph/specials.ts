import type { SupabaseClient } from '@supabase/supabase-js';
import { isChampionsLeague, isMainChampionship } from '@/lib/csfmmph/cycle';
import {
  SPECIAL_DEFINITIONS, customCupPlan, supercupPlan, validateCustomCup,
  type CustomCupInput, type SpecialDefinition, type SpecialPlan,
} from '@/lib/csfmmph/specials';
import type { CsfChampionship, CsfSeason } from '@/lib/csfmmph/types';
import { ensureSeasonCalendar } from './auto-season';
import { csfPublicClient, csfServerClient } from './client';
import { syncParticipationClubLogoSilently } from './club-logo';

export type SpecialEdition = {
  definition: SpecialDefinition;
  championship: CsfChampionship;
  open: CsfSeason | null;
  seasons: CsfSeason[];
};

const OPEN_STATUSES = ['draft', 'registration', 'scheduled', 'running', 'ready_to_close'];

export async function listSpecialEditions(): Promise<SpecialEdition[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const [{ data: championships }, { data: seasons }] = await Promise.all([
    db.from('csf_championships').select('*').in('category', ['special', 'world']),
    db.from('csf_seasons').select('*').order('created_at', { ascending: false }),
  ]);
  const rows = (championships ?? []) as CsfChampionship[];
  const allSeasons = (seasons ?? []) as CsfSeason[];

  return SPECIAL_DEFINITIONS.map((definition) => {
    const championship = rows.find((row) => row.slug === definition.slug);
    if (!championship) return null;
    const owned = allSeasons.filter((season) => season.championship_id === championship.id);
    return {
      definition,
      championship,
      open: owned.find((season) => OPEN_STATUSES.includes(season.status)) ?? null,
      seasons: owned,
    };
  }).filter((item): item is SpecialEdition => item !== null);
}

export async function ensureFormatVersion(
  supabase: SupabaseClient,
  championship: CsfChampionship,
  plan: SpecialPlan,
): Promise<string> {
  const name = `${championship.name} · format`;
  const { data: format } = await supabase
    .from('csf_championship_formats')
    .select('id')
    .eq('name', name)
    .maybeSingle();
  let formatId = format?.id as string | undefined;
  if (!formatId) {
    const { data, error } = await supabase.rpc('csf_create_format_v2', {
      p_name: name,
      p_plan: plan,
      p_description: 'Format par défaut de la compétition',
    });
    if (error) throw new Error(error.message);
    formatId = data as string;
  }
  const { data: version } = await supabase
    .from('csf_format_versions')
    .select('id')
    .eq('format_id', formatId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!version?.id) throw new Error('Format de compétition introuvable.');
  return version.id as string;
}

async function fillSeasonTeams(
  supabase: SupabaseClient,
  seasonId: string,
  pool: SpecialDefinition['pool'],
) {
  if (pool === 'champions') return;
  const { data } = await supabase
    .from('csf_clubs')
    .select('id')
    .eq('active', true)
    .eq('kind', pool === 'nations' ? 'nation' : 'club');
  const ids = (data ?? []).map((row) => row.id as string);
  if (ids.length === 0) return;
  await supabase.rpc('csf_set_season_clubs', { p_season_id: seasonId, p_club_ids: ids });
}

export async function openSpecialEdition(
  supabase: SupabaseClient,
  championship: CsfChampionship,
  options: { plan: SpecialPlan; capacity: number; label?: string },
): Promise<string> {
  const formatVersionId = await ensureFormatVersion(supabase, championship, options.plan);
  const { count } = await supabase
    .from('csf_seasons')
    .select('id', { count: 'exact', head: true })
    .eq('championship_id', championship.id);
  const edition = (count ?? 0) + 1;
  const short = championship.short_name?.trim() || championship.name;
  const label = options.label?.trim() || `${short} · Édition ${edition}`;

  const { data, error } = await supabase.rpc('csf_create_season_v2', {
    p_championship_id: championship.id,
    p_label: label,
    p_format_version_id: formatVersionId,
    p_start_date: null,
    p_end_date: null,
    p_edition_no: String(edition),
    p_plan: options.plan,
    p_registration: {
      min_participants: options.capacity,
      max_participants: options.capacity,
      team_selection_enabled: true,
      waitlist_enabled: true,
      allow_duplicate_clubs: false,
      auto_accept_applications: true,
      requires_approval: false,
    },
  });
  if (error) throw new Error(error.message);
  const seasonId = data as string;

  const { error: openError } = await supabase.rpc('csf_open_season_registration', { p_season_id: seasonId });
  if (openError) throw new Error(openError.message);

  const definition = SPECIAL_DEFINITIONS.find((item) => item.slug === championship.slug);
  if (definition) await fillSeasonTeams(supabase, seasonId, definition.pool);
  return seasonId;
}

export function planFromInput(
  definition: SpecialDefinition,
  input?: Partial<CustomCupInput>,
): { plan: SpecialPlan; capacity: number } {
  if (!definition.customizable) {
    return { plan: definition.defaultPlan(), capacity: definition.capacity };
  }
  const custom: CustomCupInput = {
    teams: Number(input?.teams ?? definition.capacity),
    groups: Number(input?.groups ?? 2),
    qualifiersPerGroup: Number(input?.qualifiersPerGroup ?? 2),
    bestThirds: Number(input?.bestThirds ?? 0),
    doubleRound: Boolean(input?.doubleRound),
    thirdPlace: Boolean(input?.thirdPlace),
    knockout: input?.knockout !== false,
  };
  const error = validateCustomCup(custom);
  if (error) throw new Error(error);
  return {
    plan: customCupPlan({
      groups: custom.groups,
      qualifiersPerGroup: custom.qualifiersPerGroup,
      bestThirds: custom.bestThirds,
      doubleRound: custom.doubleRound,
      thirdPlace: custom.thirdPlace,
      knockout: custom.knockout,
    }),
    capacity: custom.teams,
  };
}

export type SupercupSlot = {
  key: string;
  label: string;
  memberId: string;
  participationId: string;
  clubId: string | null;
  clubName: string | null;
};

export type SupercupSelection = {
  slots: SupercupSlot[];
  missing: string[];
};

type SeasonPick = Pick<CsfSeason,
  'id' | 'championship_id' | 'status' | 'closed_at' | 'created_at' |
  'champion_participation_id' | 'runner_up_participation_id'>;

export async function supercupSelection(supabase: SupabaseClient): Promise<SupercupSelection> {
  const { data: championships } = await supabase
    .from('csf_championships')
    .select('id, name, slug, kind, category');
  const rows = (championships ?? []) as Array<Pick<CsfChampionship, 'id' | 'name' | 'slug' | 'kind' | 'category'>>;
  const championsLeague = rows.find((row) => isChampionsLeague(row)) ?? null;
  const leagues = rows.filter((row) => isMainChampionship(row));

  const missing: string[] = [];
  if (!championsLeague) missing.push('Ligue des Champions');
  if (leagues.length < 5) missing.push('cinq championnats principaux');

  const ids = [championsLeague?.id, ...leagues.map((row) => row.id)].filter(Boolean) as string[];
  const { data: seasons } = ids.length > 0
    ? await supabase
      .from('csf_seasons')
      .select('id, championship_id, status, closed_at, created_at, champion_participation_id, runner_up_participation_id')
      .in('championship_id', ids)
      .in('status', ['completed', 'archived'])
      .order('closed_at', { ascending: false, nullsFirst: false })
    : { data: [] as SeasonPick[] };

  const latest = new Map<string, SeasonPick>();
  for (const season of (seasons ?? []) as SeasonPick[]) {
    if (!latest.has(season.championship_id)) latest.set(season.championship_id, season);
  }

  const picks: Array<{ key: string; label: string; season: SeasonPick; runnerUp: boolean }> = [];
  const clSeason = championsLeague ? latest.get(championsLeague.id) : undefined;
  if (championsLeague && !clSeason) missing.push('champion de la Ligue des Champions');
  if (clSeason?.champion_participation_id) {
    picks.push({
      key: championsLeague!.slug,
      label: `Champion · ${championsLeague!.name}`,
      season: clSeason,
      runnerUp: false,
    });
  } else if (championsLeague) {
    missing.push('champion de la Ligue des Champions');
  }

  const leaguePicks = leagues.map((league) => {
    const season = latest.get(league.id);
    if (!season?.champion_participation_id) {
      missing.push(`champion · ${league.name}`);
      return null;
    }
    return { key: league.slug, label: `Champion · ${league.name}`, season, runnerUp: false };
  }).filter((item): item is NonNullable<typeof item> => item !== null);
  picks.push(...leaguePicks);

  const participationIds = picks.flatMap((pick) => [
    pick.season.champion_participation_id,
    pick.season.runner_up_participation_id,
  ]).filter(Boolean) as string[];

  const { data: participations } = participationIds.length > 0
    ? await supabase
      .from('csf_participations')
      .select('id, member_id, club_id, club_name_snapshot')
      .in('id', participationIds)
    : { data: [] as Array<{ id: string; member_id: string; club_id: string | null; club_name_snapshot: string | null }> };

  const byId = new Map((participations ?? []).map((row) => [row.id as string, row]));

  let slots: SupercupSlot[] = picks.flatMap((pick) => {
    const participation = byId.get(pick.season.champion_participation_id as string);
    if (!participation) return [];
    return [{
      key: pick.key,
      label: pick.label,
      memberId: participation.member_id as string,
      participationId: participation.id as string,
      clubId: (participation.club_id as string | null) ?? null,
      clubName: (participation.club_name_snapshot as string | null) ?? null,
    }];
  });

  // Le champion d'Europe déjà champion de sa ligue libère sa place :
  // le vice-champion de cette ligue devient la sixième personne.
  const clSlot = slots.find((slot) => slot.key === championsLeague?.slug);
  if (clSlot) {
    const clash = slots.find((slot) => slot.key !== clSlot.key && slot.memberId === clSlot.memberId);
    if (clash) {
      const pick = picks.find((item) => item.key === clash.key);
      const runnerUpId = pick?.season.runner_up_participation_id;
      const runnerUp = runnerUpId ? byId.get(runnerUpId) : undefined;
      if (!runnerUp) {
        missing.push(`vice-champion · ${clash.label.replace('Champion · ', '')}`);
      } else {
        slots = slots.map((slot) => slot.key === clash.key
          ? {
            key: slot.key,
            label: `Vice-champion · ${slot.label.replace('Champion · ', '')}`,
            memberId: runnerUp.member_id as string,
            participationId: runnerUp.id as string,
            clubId: (runnerUp.club_id as string | null) ?? null,
            clubName: (runnerUp.club_name_snapshot as string | null) ?? null,
          }
          : slot);
      }
    }
  }

  return { slots, missing };
}

export async function openSupercupEdition(supabase: SupabaseClient): Promise<string> {
  const { data: championship } = await supabase
    .from('csf_championships')
    .select('*')
    .eq('slug', 'supercoupe-csfmmph')
    .maybeSingle();
  if (!championship) throw new Error('Compétition Supercoupe introuvable.');
  const row = championship as CsfChampionship;

  const selection = await supercupSelection(supabase);
  if (selection.missing.length > 0) {
    throw new Error(`Supercoupe incomplète : ${selection.missing.join(', ')}.`);
  }
  if (selection.slots.length !== 6) {
    throw new Error(`Six champions sont requis (${selection.slots.length} trouvés).`);
  }
  const members = new Set(selection.slots.map((slot) => slot.memberId));
  if (members.size !== selection.slots.length) {
    throw new Error('Deux places désignent le même player.');
  }

  const seasonId = await openSpecialEdition(supabase, row, { plan: supercupPlan(), capacity: 6 });

  const { error: participantsError } = await supabase.rpc('csf_set_participants', {
    p_season_id: seasonId,
    p_member_ids: selection.slots.map((slot) => slot.memberId),
  });
  if (participantsError) throw new Error(participantsError.message);

  const clubIds = [...new Set(selection.slots.map((slot) => slot.clubId).filter(Boolean))] as string[];
  if (clubIds.length > 0) {
    await supabase.rpc('csf_set_season_clubs', { p_season_id: seasonId, p_club_ids: clubIds });
    const { data: participations } = await supabase
      .from('csf_participations')
      .select('id, member_id')
      .eq('season_id', seasonId);
    const byMember = new Map((participations ?? []).map((item) => [item.member_id as string, item.id as string]));
    for (const slot of selection.slots) {
      const participationId = byMember.get(slot.memberId);
      if (!participationId || !slot.clubId) continue;
      await supabase.rpc('csf_set_participation_club', {
        p_participation_id: participationId,
        p_club_id: slot.clubId,
        p_reason: 'Supercoupe CSFMMPH',
      });
      await syncParticipationClubLogoSilently(participationId);
    }
  }

  const calendar = await ensureSeasonCalendar(supabase, seasonId);
  if (!calendar.launched) throw new Error(calendar.reason || 'Calendrier de la Supercoupe non généré.');
  return seasonId;
}

/**
 * Ouvre la Supercoupe de l'édition qui s'achève : appelée à la création de la
 * nouvelle édition, pour qu'elle se joue avant la première journée des ligues.
 * Idempotent.
 */
export async function ensureSupercupEdition(): Promise<string | null> {
  const supabase = await csfServerClient();
  const { data: championship } = await supabase
    .from('csf_championships')
    .select('id')
    .eq('slug', 'supercoupe-csfmmph')
    .maybeSingle();
  if (!championship?.id) return null;
  const { data: open } = await supabase
    .from('csf_seasons')
    .select('id')
    .eq('championship_id', championship.id)
    .in('status', OPEN_STATUSES)
    .limit(1)
    .maybeSingle();
  if (open?.id) return null;
  try {
    return await openSupercupEdition(supabase);
  } catch {
    return null;
  }
}
