import { cache } from 'react';
import { csfAdminClient, csfPublicClient, csfServerClient } from './client';
import { buildXi, lineupCandidates, type LineupCandidate } from '@/lib/csfmmph/lineup';
import { honoursScore, type HonoursSummary } from '@/lib/csfmmph/honours';
import { computeRatingMoves, type RatingMoves } from '@/lib/csfmmph/rating-moves';
import { performanceWeight, rankingScopeLabel, rankingWeight } from '@/lib/csfmmph/ranking-scope';
import { performanceScore } from '@/lib/csfmmph/ratings';
import { MIN_AWARD_MATCHES, playerValue, type NomineeSeasonStats } from '@/lib/csfmmph/ballon-dor';
import type { ChampionshipMatch } from '@/lib/csfmmph/championship-view';
import { isChampionsLeague } from '@/lib/csfmmph/cycle';
import { loadChampionshipPage, loadMatches, loadTeams, pickSeason, sortSeasons } from './championship';
import { listChampionships, listSeasons } from './data';
import { loadMemberHonours } from './edition-awards';

/**
 * Tournois à leur propre numérotation d'édition : chacune de leurs éditions
 * jouées dans la saison compte dans la performance, sans effacer la précédente.
 */
const SPECIAL_ACCUMULATED_SLUGS = new Set(['week-end-challenge', 'coupe-nouvel-an']);

export type BallonDorCandidate = {
  memberId: string;
  nickname: string;
  communityCode: string;
  seedRank: number;
  seedRating: number;
  seedMatches: number;
  seedCoverage: number;
};

export type BallonDorTallyRow = {
  memberId: string;
  nickname: string;
  communityCode: string;
  points: number;
  firsts: number;
  ballots: number;
  playerPoints: number;
  adminPoints: number;
  principalPoints: number;
};

export type BallonDorEdition = {
  id: string;
  editionNo: number;
  label: string;
  status: 'draft' | 'voting' | 'admin_voting' | 'closed' | 'published' | 'cancelled';
  anchorSeasonId: string | null;
  opensAt: string | null;
  closesAt: string | null;
  winnerMemberId: string | null;
  winnerNickname: string | null;
  publishedAt: string | null;
  note: string | null;
  candidates: BallonDorCandidate[];
  tally: BallonDorTallyRow[];
  ranking: BallonDorRankRow[];
  ballots: number;
};

export type BallonDorRankRow = {
  place: number;
  memberId: string;
  nickname: string;
  communityCode: string;
  club: string;
  votePoints: number;
  playerPoints: number;
  adminPoints: number;
  rating: number;
  matches: number;
  performance: number;
  honours: number;
  score: number;
  firsts: number;
  ballots: number;
};

export type BallonDorNomineeView = {
  memberId: string;
  nickname: string;
  code: string;
  club: string;
  rating: number;
  matches: number;
  rank: number;
  /** Saison agrégée, affichée quand le votant ouvre le nommé. */
  stats: NomineeSeasonStats | null;
  /** Palmarès de l'édition et carrière, affiché dans le volet du nommé. */
  honours: HonoursSummary | null;
};

export type BallonDorSpotlight =
  | { kind: 'none' }
  | {
      kind: 'vote' | 'admin_vote';
      phase: 'player' | 'admin';
      editionId: string;
      label: string;
      closesAt: string | null;
      nominees: BallonDorNomineeView[];
      selfId: string;
    }
  | {
      kind: 'reveal';
      editionId: string;
      label: string;
      publishedAt: string | null;
      top: BallonDorRankRow[];
      winner: BallonDorRankRow | null;
    };

export type BallonDorPage = {
  current: BallonDorEdition | null;
  history: BallonDorEdition[];
  nominees: BallonDorNominee[];
  leagues: string[];
  scopeLabel: string;
};

type EditionRow = {
  id: string;
  edition_no: number;
  label: string;
  status: BallonDorEdition['status'];
  anchor_season_id: string | null;
  opens_at: string | null;
  closes_at: string | null;
  winner_member_id: string | null;
  published_at: string | null;
  note: string | null;
};

async function loadTally(editionId: string): Promise<BallonDorTallyRow[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data, error } = await db.rpc('csf_ballon_dor_tally', { p_edition_id: editionId });
  if (error || !data) return [];
  return (data as Array<Record<string, unknown>>).map((row) => ({
    memberId: String(row.member_id),
    nickname: String(row.nickname ?? ''),
    communityCode: String(row.community_code ?? ''),
    points: Number(row.points ?? 0),
    firsts: Number(row.firsts ?? 0),
    ballots: Number(row.ballots ?? 0),
    playerPoints: Number(row.player_points ?? 0),
    adminPoints: Number(row.admin_points ?? 0),
    principalPoints: Number(row.principal_points ?? 0),
  }));
}

function mapRankRow(row: Record<string, unknown>): BallonDorRankRow {
  return {
    place: Number(row.place ?? 0),
    memberId: String(row.member_id ?? ''),
    nickname: String(row.nickname ?? '—'),
    communityCode: String(row.community_code ?? ''),
    club: String(row.club ?? 'Sans club'),
    votePoints: Number(row.vote_points ?? 0),
    playerPoints: Number(row.player_points ?? 0),
    adminPoints: Number(row.admin_points ?? 0),
    rating: Number(row.rating ?? 0),
    matches: Number(row.matches ?? 0),
    performance: Number(row.performance ?? 0),
    honours: Number(row.honours ?? 0),
    score: Number(row.score ?? 0),
    firsts: Number(row.firsts ?? 0),
    ballots: Number(row.ballots ?? 0),
  };
}

async function loadRanking(editionId: string): Promise<BallonDorRankRow[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data, error } = await db.rpc('csf_ballon_dor_ranking', { p_edition_id: editionId });
  if (error || !data) return [];
  return (data as Array<Record<string, unknown>>).map(mapRankRow);
}

async function loadEdition(row: EditionRow): Promise<BallonDorEdition> {
  const db = csfPublicClient();
  const [candidates, tally, ranking, ballots, winner] = await Promise.all([
    db
      ? db
        .from('csf_ballon_dor_candidates')
        .select('member_id, seed_rank, seed_rating, seed_matches, seed_coverage, member:csf_members!csf_ballon_dor_candidates_member_id_fkey(nickname, community_code)')
        .eq('edition_id', row.id)
        .order('seed_rank')
      : Promise.resolve({ data: null }),
    loadTally(row.id),
    loadRanking(row.id),
    db
      ? db.from('csf_ballon_dor_votes').select('voter_member_id', { count: 'exact', head: true }).eq('edition_id', row.id)
      : Promise.resolve({ count: 0 }),
    row.winner_member_id && db
      ? db.from('csf_members').select('nickname').eq('id', row.winner_member_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const list = ((candidates as { data: Array<Record<string, unknown>> | null }).data ?? []).map((item) => {
    const member = (item.member ?? {}) as { nickname?: string; community_code?: string };
    return {
      memberId: String(item.member_id),
      nickname: member.nickname ?? '—',
      communityCode: member.community_code ?? '',
      seedRank: Number(item.seed_rank ?? 0),
      seedRating: Number(item.seed_rating ?? 0),
      seedMatches: Number(item.seed_matches ?? 0),
      seedCoverage: Number(item.seed_coverage ?? 0),
    };
  });

  const voters = new Set<string>();
  if (db) {
    const { data: rows } = await db
      .from('csf_ballon_dor_votes')
      .select('voter_member_id')
      .eq('edition_id', row.id);
    for (const entry of (rows ?? []) as Array<{ voter_member_id: string }>) voters.add(entry.voter_member_id);
  }

  return {
    id: row.id,
    editionNo: row.edition_no,
    label: row.label,
    status: row.status,
    anchorSeasonId: row.anchor_season_id,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    winnerMemberId: row.winner_member_id,
    winnerNickname: (winner as { data: { nickname?: string } | null }).data?.nickname ?? null,
    publishedAt: row.published_at,
    note: row.note,
    candidates: list,
    tally,
    ranking,
    ballots: voters.size || ((ballots as { count?: number | null }).count ?? 0),
  };
}

/**
 * Nommés du Ballon d'Or : les vingt meilleures notes des cinq championnats
 * principaux et de la Ligue des Champions, saison en cours.
 */
export type BallonDorNominee = LineupCandidate & {
  /** Performance pondérée : ligues/LdC à 1, Week-end à 0,45, Coupe du Nouvel An à 0,50 (0..100). */
  performance: number;
  /** Palmarès de l'édition (0..100). */
  honoursScore: number;
  /** Valeur de nomination : 45 % note, 40 % performance, 15 % palmarès. */
  value: number;
  /** Trois matchs principaux minimum pour être nommé. */
  eligible: boolean;
};

export type BallonDorNominees = {
  /** Vingt nommés (valeur de nomination) : le scrutin, pas le classement des notes. */
  candidates: BallonDorNominee[];
  /** Tous les players notés du périmètre : le classement des notes ne se limite pas aux nommés. */
  allCandidates: LineupCandidate[];
  leagues: string[];
  /** Périmètre lisible : « Cinq ligues + Ligue des Champions », etc. */
  scopeLabel: string;
  anchorSeasonId: string | null;
  /** Mouvements depuis le dernier résultat validé, alignés sur `allCandidates`. */
  moves: RatingMoves;
};

/** Éligibilité de performance : ligues principales + LdC, pas le barrage. */
function isMainPerformanceChampionship(
  championship: { category?: string | null; kind?: string | null; name: string; slug?: string | null },
): boolean {
  if (championship.category !== 'main') return false;
  if (championship.name.toLocaleLowerCase('fr').includes('barrage')) return false;
  return isChampionsLeague(championship) || (championship.kind ?? 'league') === 'league';
}

/** Matchs valides d'une édition précise d'un tournoi à éditions séparées. */
async function loadSpecialSeasonMatches(seasonId: string): Promise<ChampionshipMatch[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const teams = await loadTeams(seasonId);
  return loadMatches(seasonId, new Map(teams.map((team) => [team.participationId, team])));
}

/** Calcul brut : le cron ne doit pas dépendre du cache de rendu React. */
export async function computeNominees(): Promise<BallonDorNominees> {
  const [championships, seasons] = await Promise.all([listChampionships(), listSeasons()]);
  // Toutes les compétitions comptent, sauf le barrage : chaque match pèse selon
  // son championnat (`rankingWeight`). Une compétition sans saison n'est pas chargée.
  const withSeason = new Set(seasons.map((season) => season.championship_id));
  const scoped = championships
    .map((championship) => ({ championship, weight: rankingWeight(championship) }))
    .filter((entry) => entry.weight > 0 && withSeason.has(entry.championship.id));

  const matches: ChampionshipMatch[] = [];
  let startedSeasonId: string | null = null;
  let championsSeasonId: string | null = null;

  // En parallèle : chaque championnat coûte une vingtaine de requêtes, et la
  // page dépassait le temps limite de la fonction quand ils s'enchaînaient.
  const loaded = await Promise.all(
    scoped.map(async ({ championship, weight }) => {
      const data = await loadChampionshipPage(championship.slug);
      let seasonMatches = data ? data.matches : [];
      // Les tournois à leur propre numérotation (Week-end Challenge, Coupe du
      // Nouvel An) cumulent leurs éditions de la saison : ouvrir une nouvelle
      // édition ne doit pas effacer la campagne déjà jouée du Ballon d'Or.
      if (SPECIAL_ACCUMULATED_SLUGS.has(championship.slug ?? '')) {
        const extraSeasons = seasons.filter(
          (season) => season.championship_id === championship.id
            && season.id !== data?.season?.id,
        );
        const extra = await Promise.all(
          extraSeasons.map((season) => loadSpecialSeasonMatches(season.id)),
        );
        seasonMatches = [...seasonMatches, ...extra.flat()];
      }
      return { championship, weight, data, seasonMatches };
    }),
  );
  for (const { championship, weight, data, seasonMatches } of loaded) {
    if (!data || !data.season) continue;
    const main = isMainPerformanceChampionship(championship);
    const perf = performanceWeight(championship);
    matches.push(...seasonMatches.map((match) => ({ ...match, weight, main, performanceWeight: perf })));
    const started = data.season.status !== 'registration' && data.season.status !== 'draft';
    if (!started) continue;
    // La Ligue des Champions ferme la marche : son édition est la référence.
    if (isChampionsLeague(championship)) championsSeasonId = data.season.id;
    // Le repli est une ligue principale, jamais un tournoi hors cycle.
    else if (isMainPerformanceChampionship(championship) && !startedSeasonId) startedSeasonId = data.season.id;
  }

  const anchorSeasonId = championsSeasonId ?? startedSeasonId;

  const candidates = lineupCandidates(matches).filter((candidate) => candidate.memberId);
  // La valeur de nomination combine la note (toutes compétitions), la
  // performance pondérée (ligues/LdC + Week-end Challenge) et le palmarès de
  // l'édition. Le pool est élargi avant de trancher pour qu'un Soulier d'Or ne
  // reste pas bloqué derrière vingt notes supérieures. Trois matchs principaux
  // sont exigés.
  const anchorSeason = anchorSeasonId
    ? seasons.find((season) => season.id === anchorSeasonId) ?? null
    : null;
  const pool = candidates.slice(0, 40);
  const honours = await loadMemberHonours(
    pool.map((candidate) => candidate.memberId as string),
    anchorSeason?.edition_no ?? null,
  );
  const ranked: BallonDorNominee[] = pool
    .map((candidate) => {
      const summary = honours.get(candidate.memberId as string) ?? null;
      const mainSummary = candidate.mainSummary ?? candidate.summary;
      const performance = candidate.performance ?? performanceScore(mainSummary);
      const points = honoursScore(summary);
      return {
        ...candidate,
        honours: summary,
        performance,
        honoursScore: points,
        value: playerValue({ rating: candidate.summary.average, performance, honours: points }),
        eligible: mainSummary.matches >= MIN_AWARD_MATCHES,
      };
    })
    .sort((left, right) => {
      return right.value - left.value
        || right.performance - left.performance
        || right.summary.average - left.summary.average
        || left.name.localeCompare(right.name, 'fr');
    });

  // Une édition a besoin de trois nommés. Une communauté naissante qui n'a pas
  // trois joueurs à trois matchs ouvre quand même avec les meilleures valeurs.
  const MIN_NOMINEES = 3;
  const eligible = ranked.filter((candidate) => candidate.eligible);
  return {
    candidates: (eligible.length >= MIN_NOMINEES ? eligible : ranked).slice(0, 20),
    allCandidates: candidates,
    leagues: scoped.map((entry) => entry.championship.name),
    scopeLabel: rankingScopeLabel(scoped.map((entry) => entry.weight)),
    anchorSeasonId,
    moves: computeRatingMoves(matches),
  };
}

export const loadNominees = cache(computeNominees);

/** Saisons qui comptent pour les nommés : la saison courante de chaque championnat pesé. */
async function scopedSeasonIds(): Promise<string[]> {
  const [championships, seasons] = await Promise.all([listChampionships(), listSeasons()]);
  const ids: string[] = [];
  for (const championship of championships) {
    if (rankingWeight(championship) <= 0) continue;
    const own = seasons.filter((season) => season.championship_id === championship.id);
    const season = pickSeason(sortSeasons(own));
    if (season) ids.push(season.id);
  }
  return ids;
}

/**
 * Statistiques de saison des nommés, agrégées par la base sur les mêmes saisons
 * que la nomination. Une seule requête, pour que le volet d'un nommé s'ouvre
 * sans recharger les sept championnats.
 */
export const loadNomineeSeasonStats = cache(async function loadNomineeSeasonStats(
  memberIds: string[],
): Promise<Map<string, NomineeSeasonStats>> {
  const stats = new Map<string, NomineeSeasonStats>();
  const db = csfPublicClient();
  if (!db || memberIds.length === 0) return stats;

  const seasonIds = await scopedSeasonIds();
  if (seasonIds.length === 0) return stats;

  const { data, error } = await db.rpc('csf_ballon_dor_candidate_stats', {
    p_season_ids: seasonIds,
    p_member_ids: memberIds,
  });
  if (error || !data) return stats;

  for (const item of data as Array<Record<string, unknown>>) {
    stats.set(String(item.memberId ?? ''), {
      matches: Number(item.matches ?? 0),
      wins: Number(item.wins ?? 0),
      draws: Number(item.draws ?? 0),
      losses: Number(item.losses ?? 0),
      goalsFor: Number(item.goalsFor ?? 0),
      goalsAgainst: Number(item.goalsAgainst ?? 0),
      cleanSheets: Number(item.cleanSheets ?? 0),
      competitions: Number(item.competitions ?? 0),
      shotsOnTarget: item.shotsOnTarget === null || item.shotsOnTarget === undefined ? null : Number(item.shotsOnTarget),
      possession: item.possession === null || item.possession === undefined ? null : Number(item.possession),
      passAccuracy: item.passAccuracy === null || item.passAccuracy === undefined ? null : Number(item.passAccuracy),
    });
  }
  return stats;
});

export const loadBallonDorPage = cache(async function loadBallonDorPage(): Promise<BallonDorPage> {
  const db = csfPublicClient();
  const { candidates, leagues, scopeLabel } = await loadNominees();

  if (!db) return { current: null, history: [], nominees: candidates, leagues, scopeLabel };

  const { data } = await db
    .from('csf_ballon_dor_editions')
    .select('id, edition_no, label, status, anchor_season_id, opens_at, closes_at, winner_member_id, published_at, note')
    .order('edition_no', { ascending: false })
    .limit(12);

  const rows = (data ?? []) as EditionRow[];
  const editions = await Promise.all(rows.map((row) => loadEdition(row)));
  const current = editions.find(
    (edition) => edition.status === 'voting' || edition.status === 'admin_voting' || edition.status === 'closed',
  ) ?? editions[0] ?? null;

  return {
    current,
    history: editions.filter((edition) => edition.id !== current?.id),
    nominees: candidates,
    leagues,
    scopeLabel,
  };
});

/** Édition CSFMMPH ancrée sur une édition du Ballon d'Or (via sa saison). */
async function editionNoForBallonDor(editionId: string): Promise<string | null> {
  const db = csfPublicClient();
  if (!db || !editionId) return null;
  const { data } = await db
    .from('csf_ballon_dor_editions')
    .select('anchor_season_id')
    .eq('id', editionId)
    .maybeSingle();
  const seasonId = (data as { anchor_season_id?: string | null } | null)?.anchor_season_id;
  if (!seasonId) return null;
  const { data: season } = await db
    .from('csf_seasons')
    .select('edition_no')
    .eq('id', seasonId)
    .maybeSingle();
  return (season as { edition_no?: string | null } | null)?.edition_no ?? null;
}

/**
 * Ce qu'un membre connecté doit voir en superposition : son bulletin à remplir,
 * celui des ADM, ou la révélation du top 5. La décision vit en base
 * (`csf_ballon_dor_spotlight`) : une seule source de vérité, testable en SQL.
 */
export const loadBallonDorSpotlight = cache(async function loadBallonDorSpotlight(
  memberId: string | null,
): Promise<BallonDorSpotlight> {
  if (!memberId) return { kind: 'none' };
  const db = csfAdminClient();
  if (!db) return { kind: 'none' };

  const { data, error } = await db.rpc('csf_ballon_dor_spotlight', { p_member: memberId });
  if (error || !data) return { kind: 'none' };

  const payload = data as Record<string, unknown>;
  const kind = String(payload.kind ?? 'none');

  if (kind === 'vote' || kind === 'admin_vote') {
    const nominees = Array.isArray(payload.nominees) ? payload.nominees : [];
    const rows: BallonDorNomineeView[] = nominees.map((item) => {
      const row = item as Record<string, unknown>;
      return {
        memberId: String(row.memberId ?? ''),
        nickname: String(row.nickname ?? '—'),
        code: String(row.code ?? ''),
        club: String(row.club ?? 'Sans club'),
        rating: Number(row.rating ?? 0),
        matches: Number(row.matches ?? 0),
        rank: Number(row.rank ?? 0),
        stats: null,
        honours: null,
      };
    });
    const editionNo = await editionNoForBallonDor(String(payload.editionId ?? ''));
    const [stats, honours] = await Promise.all([
      loadNomineeSeasonStats(rows.map((row) => row.memberId)),
      loadMemberHonours(rows.map((row) => row.memberId), editionNo),
    ]);
    return {
      kind,
      phase: kind === 'vote' ? 'player' : 'admin',
      editionId: String(payload.editionId ?? ''),
      label: String(payload.label ?? 'Ballon d’Or'),
      closesAt: (payload.closesAt as string | null) ?? null,
      selfId: String(payload.selfId ?? memberId),
      nominees: rows.map((row) => {
        const own = stats.get(row.memberId) ?? null;
        // `matches` compte la saison entière, pas la photo de l'ouverture.
        return {
          ...row,
          matches: own?.matches ?? row.matches,
          stats: own,
          honours: honours.get(row.memberId) ?? null,
        };
      }),
    };
  }

  if (kind === 'reveal') {
    const top = Array.isArray(payload.top) ? payload.top : [];
    const mapped = top.map((item) => {
      const row = item as Record<string, unknown>;
      return {
        place: Number(row.position ?? 0),
        memberId: String(row.memberId ?? ''),
        nickname: String(row.nickname ?? '—'),
        communityCode: String(row.code ?? ''),
        club: String(row.club ?? 'Sans club'),
        votePoints: Number(row.votePoints ?? 0),
        playerPoints: 0,
        adminPoints: 0,
        rating: Number(row.rating ?? 0),
        matches: Number(row.matches ?? 0),
        performance: Number(row.performance ?? 0),
        honours: Number(row.honours ?? 0),
        score: Number(row.score ?? 0),
        firsts: 0,
        ballots: 0,
      };
    });
    const stats = await loadNomineeSeasonStats(mapped.map((row) => row.memberId));
    const live = mapped.map((row) => ({ ...row, matches: stats.get(row.memberId)?.matches ?? row.matches }));
    return {
      kind: 'reveal',
      editionId: String(payload.editionId ?? ''),
      label: String(payload.label ?? 'Ballon d’Or'),
      publishedAt: (payload.publishedAt as string | null) ?? null,
      top: live,
      winner: live[0] ?? null,
    };
  }

  return { kind: 'none' };
});

/** Compteurs du scrutin, réservés aux ADM principaux (RLS de la RPC). */
export const loadAttendance = cache(async function loadAttendance(editionId: string) {
  const supabase = await csfServerClient();
  const { data, error } = await supabase.rpc('csf_ballon_dor_attendance', { p_edition_id: editionId });
  if (error || !data) return { eligible: 0, playerBallots: 0, adminBallots: 0, abstentions: 0 };
  const row = data as Record<string, unknown>;
  return {
    eligible: Number(row.eligible ?? 0),
    playerBallots: Number(row.playerBallots ?? 0),
    adminBallots: Number(row.adminBallots ?? 0),
    abstentions: Number(row.abstentions ?? 0),
  };
});

/**
 * Contexte de vote d'un membre sur une édition : éligibilité, phase en cours et
 * bulletin déjà déposé. Lu avec la clé de service, car l'éligibilité est une
 * décision serveur, jamais une règle d'affichage.
 */
export const loadBallotContext = cache(async function loadBallotContext(
  memberId: string,
  edition: { id: string; status: string },
): Promise<{ eligible: boolean; phase: 'player' | 'admin'; ownBallot: string[] | null; abstained: boolean }> {
  const phase: 'player' | 'admin' = edition.status === 'admin_voting' ? 'admin' : 'player';
  const db = csfAdminClient();
  if (!db) return { eligible: false, phase, ownBallot: null, abstained: false };

  const [eligible, ballot, abstention] = await Promise.all([
    db.rpc('csf_ballon_dor_eligible', { p_member: memberId, p_edition_id: edition.id }),
    db
      .from('csf_ballon_dor_votes')
      .select('candidate_member_id, rank')
      .eq('edition_id', edition.id)
      .eq('phase', phase)
      .eq('voter_member_id', memberId)
      .order('rank'),
    db
      .from('csf_ballon_dor_abstentions')
      .select('member_id', { count: 'exact', head: true })
      .eq('edition_id', edition.id)
      .eq('phase', phase)
      .eq('member_id', memberId),
  ]);

  const rows = (ballot.data ?? []) as Array<{ candidate_member_id: string }>;
  return {
    eligible: Boolean(eligible.data),
    phase,
    ownBallot: rows.length === 3 ? rows.map((row) => row.candidate_member_id) : null,
    abstained: (abstention.count ?? 0) > 0,
  };
});

/** Onze de la saison d'une édition déjà publiée, pour l'afficher sur la page. */
export function lineupFromNominees(candidates: LineupCandidate[]) {
  return buildXi(candidates);
}

export type BallonDorAutomationReport = {
  closed: number;
  published: number;
  cancelled: number;
  opened: string | null;
  skipped?: string;
};

/**
 * Cycle automatique du Ballon d'Or : clôture des votes échus, dépouillement,
 * publication du lauréat et ouverture de l'édition suivante. Seul le vote
 * reste manuel. Idempotent : chaque étape ne fait que ce qui est dû.
 */
export async function runBallonDorAutomation(): Promise<BallonDorAutomationReport> {
  const db = csfAdminClient();
  if (!db) {
    return { closed: 0, published: 0, cancelled: 0, opened: null, skipped: 'Service role absent.' };
  }

  const { candidates, anchorSeasonId } = await computeNominees();
  const ballotSeed = candidates
    .filter((candidate) => candidate.memberId)
    .slice(0, 20)
    .map((candidate, index) => ({
      memberId: candidate.memberId,
      rank: index + 1,
      rating: Number(candidate.summary.average.toFixed(2)),
      matches: candidate.summary.matches,
      coverage: Number(candidate.summary.coverage.toFixed(3)),
    }));

  const { data, error } = await db.rpc('csf_auto_ballon_dor', {
    p_candidates: ballotSeed,
    p_label: `Ballon d’Or ${new Date().getFullYear()}`,
    p_anchor_season_id: anchorSeasonId,
    p_days: 7,
  });
  if (error) {
    return { closed: 0, published: 0, cancelled: 0, opened: null, skipped: error.message };
  }

  const report = (data ?? {}) as Record<string, unknown>;
  return {
    closed: Number(report.closed ?? 0),
    published: Number(report.published ?? 0),
    cancelled: Number(report.cancelled ?? 0),
    opened: (report.opened as string | null) ?? null,
  };
}
