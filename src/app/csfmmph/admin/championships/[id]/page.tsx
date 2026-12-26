import type { Metadata } from 'next';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ParticipantsIdentity } from '@/components/csfmmph/admin/ParticipantsIdentity';
import { CsfLogo, Empty, SectionHead, StandingsTable, StatusBadge } from '@/components/csfmmph/ui';
import type { CsfChampionship, CsfSeason, CsfStandingRow } from '@/lib/csfmmph/types';
import { getSeasonStandings } from '@/server/csfmmph/data';
import { csfServerClient } from '@/server/csfmmph/client';
import { canManageChampionship, requireCsfMember } from '@/server/csfmmph/session';
import {
  correctResultAction,
  declareForfeitAction,
  seedKnockoutAction,
  setParticipantsAction,
  submitResultAction,
  validateResultAction,
} from '../../../actions';
import {
  placePendingQualificationsAction,
  fillSeasonClubsAction,
  setSeasonClubsAction,
} from '../../../competition-actions';

type AdminParticipant = {
  participation_id: string;
  member_id: string;
  nickname: string;
  community_code: string | null;
  display_name: string | null;
  status: string;
  club_id: string | null;
  club_name: string | null;
  logo_path: string | null;
};

type AdminClubOption = {
  club_id: string;
  name: string;
  short_name: string | null;
  league_name: string | null;
  logo_path: string | null;
  authorized: boolean;
  held_by: string | null;
  held_by_nickname: string | null;
};

type AdminSeasonPhase = {
  id: string;
  ordinal: number;
  name: string;
  phase_type: string;
  status: string;
  settings: Record<string, unknown> | null;
};

type AdminPhaseGroup = {
  id: string;
  phase_id: string;
  code: string;
  name: string;
  ordinal: number;
};

type AdminPhaseEntry = {
  phase_id: string;
  group_id: string | null;
  participation_id: string;
};

export const metadata: Metadata = { title: 'Gestion du championnat' };

export default async function ChampionshipAdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ season?: string; ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { season: seasonParam, ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!canManageChampionship(session, id)) {
    redirect('/csfmmph/admin?error=Droits%20insuffisants.');
  }

  const supabase = await csfServerClient();
  const [{ data: championship }, { data: seasons }, { data: members }] = await Promise.all([
    supabase.from('csf_championships').select('*').eq('id', id).maybeSingle(),
    supabase.from('csf_seasons').select('*').eq('championship_id', id).order('label', { ascending: false }),
    supabase.from('csf_members').select('*').eq('status', 'active').order('nickname'),
  ]);

  if (!championship) notFound();
  const championshipRow = championship as CsfChampionship;
  const seasonList = (seasons ?? []) as CsfSeason[];
  const openSeason = seasonList.find((s) => !['archived', 'completed'].includes(s.status)) ?? null;
  const selectedSeason = seasonList.find((s) => s.id === seasonParam) ?? openSeason ?? seasonList[0] ?? null;
  const seasonLocked = !selectedSeason || ['archived', 'completed'].includes(selectedSeason.status);

  let participants: AdminParticipant[] = [];
  let clubs: AdminClubOption[] = [];
  let loadError: string | null = null;
  let matches: Array<Record<string, unknown>> = [];
  let results = new Map<string, { home_score: number; away_score: number }>();
  let standings: CsfStandingRow[] = [];
  let capacity: number | null = null;
  let seasonPhases: AdminSeasonPhase[] = [];
  let seasonGroups: AdminPhaseGroup[] = [];
  let seasonEntries: AdminPhaseEntry[] = [];

  if (selectedSeason) {
    const [
      { data: participantRows, error: participantError },
      { data: clubRows, error: clubError },
      { data: matchRows },
      standingsRows,
    ] = await Promise.all([
      supabase.rpc('csf_admin_participations', { p_season_id: selectedSeason.id }),
      supabase.rpc('csf_admin_season_clubs', { p_season_id: selectedSeason.id }),
      supabase.from('csf_matches').select('*').eq('season_id', selectedSeason.id).order('matchday', { ascending: true, nullsFirst: false }),
      getSeasonStandings(selectedSeason.id),
    ]);
    loadError = participantError?.message ?? clubError?.message ?? null;
    participants = (participantRows ?? []) as AdminParticipant[];
    clubs = (clubRows ?? []) as AdminClubOption[];
    matches = matchRows ?? [];
    standings = standingsRows ?? [];

    const matchIds = matches.map((m) => m.id as string);
    if (matchIds.length > 0) {
      const { data: resultRows } = await supabase
        .from('csf_match_results')
        .select('match_id, home_score, away_score')
        .in('match_id', matchIds)
        .eq('is_current', true);
      results = new Map((resultRows ?? []).map((r) => [r.match_id as string, { home_score: r.home_score, away_score: r.away_score }]));
    }

    const [{ data: registration }, { data: phaseRows }] = await Promise.all([
      supabase
        .from('csf_season_registration_settings')
        .select('max_participants')
        .eq('season_id', selectedSeason.id)
        .maybeSingle(),
      supabase
        .from('csf_season_phases')
        .select('id, ordinal, name, phase_type, status, settings')
        .eq('season_id', selectedSeason.id)
        .order('ordinal'),
    ]);
    capacity = registration?.max_participants ?? null;
    seasonPhases = (phaseRows ?? []) as AdminSeasonPhase[];

    const phaseIds = seasonPhases.map((phase) => phase.id);
    if (phaseIds.length > 0) {
      const [{ data: groupRows }, { data: entryRows }] = await Promise.all([
        supabase
          .from('csf_phase_groups')
          .select('id, phase_id, code, name, ordinal')
          .in('phase_id', phaseIds)
          .order('ordinal'),
        supabase
          .from('csf_phase_entries')
          .select('phase_id, group_id, participation_id')
          .in('phase_id', phaseIds),
      ]);
      seasonGroups = (groupRows ?? []) as AdminPhaseGroup[];
      seasonEntries = (entryRows ?? []) as AdminPhaseEntry[];
    }
  }

  let pendingQualifications = 0;
  if (selectedSeason) {
    const { count } = await supabase
      .from('csf_qualifications')
      .select('id', { count: 'exact', head: true })
      .eq('target_championship_id', id)
      .in('status', ['pending', 'waitlisted'])
      .or(`target_season_id.is.null,target_season_id.eq.${selectedSeason.id}`);
    pendingQualifications = count ?? 0;
  }

  const participationMap = new Map(participants.map((p) => [p.participation_id, p]));
  const seasonClubIds = new Set(clubs.filter((club) => club.authorized).map((club) => club.club_id));
  const selectedIds = new Set(participants.map((p) => p.member_id));
  const sideName = (participationId: string | null) => {
    if (!participationId) return 'À déterminer';
    return participationMap.get(participationId)?.nickname ?? 'Player';
  };
  const sideLogo = (participationId: string | null) => {
    if (!participationId) return null;
    return participationMap.get(participationId)?.logo_path ?? null;
  };
  const seasonKind = String((selectedSeason?.settings_snapshot as Record<string, unknown> | null)?.kind ?? '');
  const hasKnockout = matches.some((match) => match.stage === 'knockout');
  const groupMatches = matches.filter((match) => match.stage === 'group');
  const groupReady = groupMatches.length > 0
    && groupMatches.every((match) => ['validated', 'forfeit'].includes(String(match.status)));
  const needsKnockout = seasonKind === 'groups_knockout' && !hasKnockout && groupReady;

  const seasonGroupPhases = seasonPhases.filter((phase) => phase.phase_type === 'group');
  const seasonKnockoutPhases = seasonPhases.filter((phase) => phase.phase_type === 'knockout');
  const groupsForPhase = (phase: AdminSeasonPhase): AdminPhaseGroup[] => {
    const stored = seasonGroups.filter((group) => group.phase_id === phase.id);
    if (stored.length > 0) return stored;
    const declared = Number((phase.settings as { groups?: number } | null)?.groups ?? 0);
    return Array.from({ length: declared }, (_, index) => {
      const code = String.fromCharCode(65 + index);
      return {
        id: `${phase.id}-${code}`,
        phase_id: phase.id,
        code,
        name: `Groupe ${code}`,
        ordinal: index + 1,
      };
    });
  };
  const entriesForGroup = (group: AdminPhaseGroup) => seasonEntries.filter(
    (entry) => entry.phase_id === group.phase_id && entry.group_id === group.id,
  );
  const groupSize = (groups: AdminPhaseGroup[]) => (
    capacity && groups.length > 0 ? Math.ceil(capacity / groups.length) : null
  );

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Gestion du championnat</div>
            <h1 className="csf-h1">{championshipRow.name}</h1>
            <div className="csf-row">
              <StatusBadge status={selectedSeason?.status ?? championshipRow.status} />
              {seasonList.length > 1 ? (
                <div className="csf-season-switch" aria-label="Choisir la saison">
                  {seasonList.map((season) => (
                    <Link
                      key={season.id}
                      href={`/csfmmph/admin/championships/${id}?season=${season.id}`}
                      className={`csf-season-pill${season.id === selectedSeason?.id ? ' is-active' : ''}`}
                      aria-current={season.id === selectedSeason?.id ? 'true' : undefined}
                    >
                      {season.label}
                    </Link>
                  ))}
                </div>
              ) : selectedSeason ? (
                <span className="csf-small csf-muted">Saison {selectedSeason.label}</span>
              ) : null}
            </div>
          </div>
          <div className="csf-actions">
            <Link href="/csfmmph/admin/championships" className="csf-btn csf-btn--ghost">Championnats</Link>
            {session.isPrincipal ? <Link href="/csfmmph/admin/season" className="csf-btn csf-btn--gold">Saison</Link> : null}
            <Link href={`/csfmmph/championships/${championshipRow.slug}`} className="csf-btn csf-btn--ghost">Vue publique</Link>
          </div>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok === '1' ? 'Opération enregistrée.' : ok}</div> : null}
      {loadError ? (
        <div className="csf-alert csf-alert--error">
          {/could not find (the )?function/i.test(loadError)
            ? 'La base de données est en retard : la migration CSFMMPH n’est pas appliquée. Exécutez supabase/CATCHUP_20261211.sql dans le SQL Editor Supabase.'
            : `Chargement incomplet de la saison : ${loadError}. Rechargez la page.`}
        </div>
      ) : null}
      <nav className="csf-jump-nav" aria-label="Sections de la gestion" data-csf-tour="admin-season-jump">
        <a href="#participants">Clubs et logos</a>
        <a href="#clubs">Clubs autorisés</a>
        {seasonGroupPhases.length > 0 ? <a href="#groupes">Groupes</a> : null}
        <a href="#classement">Classement</a>
        <a href="#matchs">Matchs</a>
      </nav>
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      {selectedSeason ? (
        <>
          {!seasonLocked && (needsKnockout || pendingQualifications > 0) ? (
            <section className="csf-todo" aria-label="Actions en attente">
              {needsKnockout ? (
                <div className="csf-todo__row">
                  <span className="csf-todo__text">
                    Tous les matchs de groupe sont validés : le tableau final peut être semé.
                  </span>
                  <ActionForm action={seedKnockoutAction}>
                    <input type="hidden" name="seasonId" value={selectedSeason.id} />
                    <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">
                      Générer les phases finales
                    </button>
                  </ActionForm>
                </div>
              ) : null}
              {pendingQualifications > 0 ? (
                <div className="csf-todo__row">
                  <span className="csf-todo__text">
                    {pendingQualifications} qualification{pendingQualifications > 1 ? 's' : ''} en attente
                    de placement dans cette saison.
                  </span>
                  <ActionForm action={placePendingQualificationsAction}>
                    <input type="hidden" name="targetSeasonId" value={selectedSeason.id} />
                    <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">
                      Placer les qualifications
                    </button>
                  </ActionForm>
                </div>
              ) : null}
            </section>
          ) : null}
          <div className="csf-grid">
            <section className="csf-section">
              <SectionHead kicker="Participants" title="Sélection des players" />
              {session.isPrincipal ? (
                <ActionForm className="csf-card csf-form" action={setParticipantsAction}>
                  <input type="hidden" name="seasonId" value={selectedSeason.id} />
                  <input type="hidden" name="renderedMemberIds" value={[...selectedIds].join(',')} />
                  <div className="csf-section" style={{ maxHeight: 320, overflowY: 'auto' }}>
                    {(members ?? []).map((member) => (
                      <label key={member.id} className="csf-check">
                        <input type="checkbox" name="memberIds" value={member.id} defaultChecked={selectedIds.has(member.id)} />
                        <span>{member.nickname} · <span className="csf-small csf-muted">{member.community_code}</span></span>
                      </label>
                    ))}
                  </div>
                  <button className="csf-btn csf-btn--gold" type="submit">Enregistrer les participants</button>
                </ActionForm>
              ) : (
                <div className="csf-card">
                  <p className="csf-small csf-muted">
                    La sélection des participants est réservée aux ADM principaux.
                    Vous pouvez gérer les clubs, les logos et les résultats de ce championnat.
                  </p>
                </div>
              )}
            </section>

            <section className="csf-section" data-csf-tour="admin-participants">
              <SectionHead kicker="Étape 1 · Club et logo" title="Identité de chaque player" id="participants" />
              <p className="csf-hint">
                La liste reste repliée : cliquez sur un player pour ouvrir sa fiche. Les players sans club
                sont signalés en ambre. Un club marqué « hors saison » est ajouté automatiquement aux clubs
                autorisés ; le logo envoyé s’affiche devant le nom du player dans le classement.
              </p>
              <ParticipantsIdentity
                seasonId={selectedSeason.id}
                participants={participants}
                clubs={clubs}
                availableMembers={(members ?? [])
                  .filter((member) => !selectedIds.has(member.id))
                  .map((member) => ({ id: member.id, nickname: member.nickname, community_code: member.community_code }))}
                locked={seasonLocked}
                canReplace={session.isPrincipal}
              />
            </section>
          </div>

          <section className="csf-section" data-csf-tour="admin-season-clubs">
            <SectionHead kicker="Étape 2 · Catalogue" title={`Clubs autorisés · ${seasonClubIds.size}`} id="clubs" />
            {seasonClubIds.size === 0 ? (
              <div className="csf-alert csf-alert--error" role="status">
                <b>Aucun club autorisé : personne ne peut candidater.</b> Tant que cette liste est vide, la page
                publique affiche « Clubs en préparation » et les inscriptions restent bloquées.
                <ActionForm action={fillSeasonClubsAction} style={{ marginTop: 10 }}>
                  <input type="hidden" name="seasonId" value={selectedSeason.id} />
                  <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">
                    Reprendre les clubs du championnat
                  </button>
                </ActionForm>
              </div>
            ) : null}
            <ActionForm className="csf-card csf-form" action={setSeasonClubsAction}>
              <input type="hidden" name="seasonId" value={selectedSeason.id} />
              <p className="csf-hint">
                {seasonClubIds.size} club(s) autorisé(s). Chaque club ne peut être attribué qu’à un seul player.
                Modifiable tant que le calendrier n’est pas généré ; un club déjà attribué ne peut pas être retiré.
              </p>
              <div className="csf-section" style={{ maxHeight: 320, overflowY: 'auto' }}>
                {clubs.map((club) => (
                  <label key={club.club_id} className="csf-check">
                    <input type="checkbox" name="clubIds" value={club.club_id} defaultChecked={club.authorized} />
                    <span>
                      {club.name}
                      {club.league_name ? <span className="csf-small csf-muted"> · {club.league_name}</span> : null}
                      {club.held_by_nickname ? <span className="csf-small csf-muted"> · pris par {club.held_by_nickname}</span> : null}
                    </span>
                  </label>
                ))}
              </div>
              <button className="csf-btn csf-btn--ghost" type="submit">Enregistrer les clubs autorisés</button>
            </ActionForm>
          </section>

          {seasonGroupPhases.length > 0 ? (
            <section className="csf-section" data-csf-tour="admin-groups">
              <SectionHead kicker="Format" title="Groupes" id="groupes" />
              <p className="csf-hint">
                {capacity ? `${capacity} équipes` : `${participants.length} participant(s)`} ·{' '}
                {seasonGroupPhases.reduce((total, phase) => total + groupsForPhase(phase).length, 0)} groupe(s).
                Les groupes sont posés à l’ouverture ; ils se remplissent à mesure que les players rejoignent.
              </p>
              {seasonGroupPhases.map((phase) => {
                const groups = groupsForPhase(phase);
                const perGroup = groupSize(groups);
                return (
                  <div className="csf-card" key={phase.id} style={{ marginTop: 12 }}>
                    <div className="csf-spread">
                      <div>
                        <b>{phase.name}</b>
                        <div className="csf-small csf-muted">
                          {groups.length} groupe{groups.length > 1 ? 's' : ''}
                          {perGroup ? ` · ${perGroup} équipes par groupe` : ''}
                        </div>
                      </div>
                      <StatusBadge status={phase.status} />
                    </div>
                    <div className="csf-grid" style={{ marginTop: 12 }}>
                      {groups.map((group) => {
                        const entries = entriesForGroup(group);
                        const empty = perGroup ? Math.max(perGroup - entries.length, 0) : 0;
                        return (
                          <div className="csf-card" key={group.id}>
                            <div className="csf-spread">
                              <b>{group.name}</b>
                              <span className="csf-small csf-muted">
                                {entries.length}{perGroup ? `/${perGroup}` : ''}
                              </span>
                            </div>
                            <ul className="csf-small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                              {entries.map((entry) => (
                                <li key={entry.participation_id}>
                                  {participationMap.get(entry.participation_id)?.nickname ?? 'Player'}
                                </li>
                              ))}
                              {Array.from({ length: empty }, (_, index) => (
                                <li key={`empty-${index}`} className="csf-muted">Place à pourvoir</li>
                              ))}
                              {entries.length === 0 && !perGroup ? (
                                <li className="csf-muted">En attente des joueurs</li>
                              ) : null}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {seasonKnockoutPhases.length > 0 ? (
                <p className="csf-hint" style={{ marginTop: 12 }}>
                  Phase finale : {seasonKnockoutPhases.map((phase) => phase.name).join(' · ')}.
                  {' '}Elle se génère dès que tous les matchs de groupe sont validés.
                </p>
              ) : null}
            </section>
          ) : null}

          <section className="csf-section">
            <SectionHead kicker="Classement" title="Classement en direct" id="classement" />
            <StandingsTable rows={standings} />
          </section>

          <section className="csf-section">
            <SectionHead kicker="Matchs" title={`${matches.length} match(s)`} id="matchs" />
            {matches.length === 0 ? (
              <Empty>Le calendrier n’a pas encore été généré.</Empty>
            ) : (
              <div className="csf-section">
                {matches.map((match) => {
                  const matchId = match.id as string;
                  const homeId = match.home_participation_id as string | null;
                  const awayId = match.away_participation_id as string | null;
                  const result = results.get(matchId);
                  const status = match.status as string;
                  return (
                    <div key={matchId} className="csf-card">
                      <div className="csf-spread">
                        <span className="csf-small csf-muted">
                          {(match.round_label as string) || (match.matchday ? `Journée ${match.matchday}` : 'Match')} · {match.stage as string}
                        </span>
                        <StatusBadge status={status} />
                      </div>
                      <div className="csf-match">
                        <span className="csf-match-side">
                          <CsfLogo path={sideLogo(homeId)} name={sideName(homeId)} size="sm" />
                          <span className="csf-team-name">{sideName(homeId)}</span>
                        </span>
                        <span className="csf-score">
                          {result ? `${result.home_score} – ${result.away_score}` : 'vs'}
                        </span>
                        <span className="csf-match-side csf-match-side--away">
                          <CsfLogo path={sideLogo(awayId)} name={sideName(awayId)} size="sm" />
                          <span className="csf-team-name">{sideName(awayId)}</span>
                        </span>
                      </div>

                      {status === 'scheduled' || status === 'pending' || status === 'postponed' || status === 'live' ? (
                        <ActionForm className="csf-row" action={submitResultAction}>
                          <input type="hidden" name="matchId" value={matchId} />
                          <input type="hidden" name="seasonId" value={selectedSeason.id} />
                          <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="homeScore" placeholder="Dom." defaultValue={result?.home_score ?? ''} required />
                          <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="awayScore" placeholder="Ext." defaultValue={result?.away_score ?? ''} required />
                          <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="homePenalties" placeholder="Tab. D" />
                          <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="awayPenalties" placeholder="Tab. E" />
                          <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit" name="intent" value="live">Laisser en cours</button>
                          <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit" name="intent" value="finish">Terminer</button>
                        </ActionForm>
                      ) : null}

                      {status === 'submitted' ? (
                        <div className="csf-row">
                          <ActionForm action={validateResultAction}>
                            <input type="hidden" name="matchId" value={matchId} />
                            <input type="hidden" name="seasonId" value={selectedSeason.id} />
                            <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Valider</button>
                          </ActionForm>
                          <ActionForm
                            className="csf-row"
                            action={declareForfeitAction}
                            confirm={{
                              title: 'Déclarer un forfait ?',
                              body: 'Le match est clos et attribué au vainqueur choisi. Le résultat entre immédiatement dans le classement.',
                              tone: 'danger',
                              confirmLabel: 'Déclarer le forfait',
                              note: 'Le forfait se corrige ensuite depuis « Corriger le résultat ».',
                            }}
                          >
                            <input type="hidden" name="matchId" value={matchId} />
                            <input type="hidden" name="seasonId" value={selectedSeason.id} />
                            <select className="csf-select" name="winnerId" style={{ maxWidth: 190 }} required>
                              <option value="">Vainqueur…</option>
                              <option value={homeId ?? ''}>{sideName(homeId)}</option>
                              <option value={awayId ?? ''}>{sideName(awayId)}</option>
                            </select>
                            <input className="csf-input" name="reason" placeholder="Motif du forfait" required style={{ maxWidth: 200 }} />
                            <button className="csf-btn csf-btn--danger csf-btn--sm" type="submit">Forfait</button>
                          </ActionForm>
                        </div>
                      ) : null}

                      {status === 'validated' || status === 'forfeit' ? (
                        <details>
                          <summary className="csf-small csf-gold" style={{ cursor: 'pointer' }}>Corriger le résultat</summary>
                          <ActionForm className="csf-row" action={correctResultAction} style={{ marginTop: 10 }}>
                            <input type="hidden" name="matchId" value={matchId} />
                            <input type="hidden" name="seasonId" value={selectedSeason.id} />
                            <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="homeScore" required />
                            <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="awayScore" required />
                            <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="homePenalties" placeholder="Tab. D" />
                            <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="awayPenalties" placeholder="Tab. E" />
                            <input className="csf-input" name="reason" placeholder="Justification obligatoire" required />
                            <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Corriger</button>
                          </ActionForm>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
