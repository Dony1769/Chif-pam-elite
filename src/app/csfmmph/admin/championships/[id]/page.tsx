import type { Metadata } from 'next';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ParticipationLogoUploader } from '@/components/csfmmph/ParticipationLogoUploader';
import { CsfLogo, Empty, SectionHead, StandingsTable, StatusBadge, formatDate } from '@/components/csfmmph/ui';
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
  generatePhaseAction,
  placePendingQualificationsAction,
  replaceParticipantAction,
  setParticipationClubAction,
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
  let phases: Array<Record<string, unknown>> = [];

  if (selectedSeason) {
    const [
      { data: participantRows, error: participantError },
      { data: clubRows, error: clubError },
      { data: matchRows },
      standingsRows,
      { data: phaseRows },
    ] = await Promise.all([
      supabase.rpc('csf_admin_participations', { p_season_id: selectedSeason.id }),
      supabase.rpc('csf_admin_season_clubs', { p_season_id: selectedSeason.id }),
      supabase.from('csf_matches').select('*').eq('season_id', selectedSeason.id).order('matchday', { ascending: true, nullsFirst: false }),
      getSeasonStandings(selectedSeason.id),
      supabase.from('csf_season_phases').select('*').eq('season_id', selectedSeason.id).order('ordinal'),
    ]);
    loadError = participantError?.message ?? clubError?.message ?? null;
    participants = (participantRows ?? []) as AdminParticipant[];
    clubs = (clubRows ?? []) as AdminClubOption[];
    phases = phaseRows ?? [];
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

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Gestion du championnat</div>
            <h1 className="csf-h1">{championshipRow.name}</h1>
            <div className="csf-row">
              <StatusBadge status={championshipRow.status} />
              <span className="csf-small csf-muted">{seasonList.length} saison(s)</span>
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
        <a href="#classement">Classement</a>
        <a href="#matchs">Matchs</a>
      </nav>
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      {selectedSeason ? (
        <>
          <section className="csf-card">
            <div className="csf-spread">
              <div>
                <div className="csf-kicker">{seasonLocked ? 'Saison clôturée' : 'Saison en cours'}</div>
                <h2 className="csf-h2">{selectedSeason.label}</h2>
                <p className="csf-small csf-muted">
                  {formatDate(selectedSeason.start_date)} → {formatDate(selectedSeason.end_date)} ·{' '}
                  {selectedSeason.participant_count} participants · {selectedSeason.match_count} matchs
                </p>
                <p className="csf-hint">
                  {seasonLocked
                    ? 'Les résultats restent corrigeables tant que la saison suivante n’est pas lancée. Chaque correction est justifiée et versionnée.'
                    : selectedSeason.status === 'registration'
                      ? 'Inscriptions ouvertes : le calendrier se génère seul dès que l’effectif est complet.'
                      : selectedSeason.match_count === 0
                        ? 'Effectif complet : le calendrier se génère automatiquement.'
                        : 'La saison se clôture seule quand le dernier match est validé.'}
                </p>
                {seasonList.length > 1 ? (
                  <div className="csf-row" style={{ marginTop: 10 }}>
                    <span className="csf-small csf-muted">Autres saisons :</span>
                    {seasonList
                      .filter((season) => season.id !== selectedSeason.id)
                      .map((season) => (
                        <Link
                          key={season.id}
                          href={`/csfmmph/admin/championships/${id}?season=${season.id}`}
                          className="csf-btn csf-btn--ghost csf-btn--sm"
                        >
                          {season.label}
                        </Link>
                      ))}
                  </div>
                ) : null}
              </div>
              <div className="csf-actions">
                <StatusBadge status={selectedSeason.status} />
                <Link href={`/csfmmph/seasons/${selectedSeason.id}`} className="csf-btn csf-btn--ghost csf-btn--sm">Vue publique</Link>
              </div>
            </div>
            {seasonKind === 'groups_knockout' && !hasKnockout && !seasonLocked ? (
              <div className="csf-row" style={{ marginTop: 12 }}>
                {groupReady ? (
                  <ActionForm action={seedKnockoutAction}>
                    <input type="hidden" name="seasonId" value={selectedSeason.id} />
                    <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Générer les phases finales</button>
                  </ActionForm>
                ) : (
                  <span className="csf-small csf-muted">Validez tous les matchs de groupe pour générer les phases finales.</span>
                )}
              </div>
            ) : null}
          </section>

          {phases.length > 0 ? (
            <section className="csf-section">
              <SectionHead kicker="Architecture" title="Phases et calendriers" />
              <div className="csf-grid">
                {phases.map((phase) => {
                  const phaseMatches = matches.filter((match) => match.phase_id === phase.id);
                  const done = phaseMatches.filter((match) => ['validated', 'forfeit', 'cancelled'].includes(String(match.status))).length;
                  return (
                    <div key={phase.id as string} className="csf-card">
                      <div className="csf-card-head">
                        <div>
                          <div className="csf-kicker">Phase {String(phase.ordinal)} · {String(phase.phase_type)}</div>
                          <h3 className="csf-card-title">{String(phase.name)}</h3>
                        </div>
                        <StatusBadge status={String(phase.status)} />
                      </div>
                      <p className="csf-small csf-muted">{done} / {phaseMatches.length} match(s) traité(s)</p>
                      <ActionForm action={generatePhaseAction}>
                        <input type="hidden" name="seasonId" value={selectedSeason.id} />
                        <input type="hidden" name="phaseId" value={phase.id as string} />
                        <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">
                          {phaseMatches.length > 0 ? 'Régénérer la phase' : 'Générer la phase'}
                        </button>
                      </ActionForm>
                    </div>
                  );
                })}
              </div>
              <ActionForm action={placePendingQualificationsAction} style={{ marginTop: 12 }}>
                <input type="hidden" name="targetSeasonId" value={selectedSeason.id} />
                <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Placer les qualifications en attente</button>
              </ActionForm>
            </section>
          ) : null}

          <div className="csf-grid">
            <section className="csf-section">
              <SectionHead kicker="Participants" title="Sélection des players" />
              {session.isPrincipal ? (
                <ActionForm className="csf-card csf-form" action={setParticipantsAction}>
                  <input type="hidden" name="seasonId" value={selectedSeason.id} />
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
                Choisissez le club dans la liste puis cliquez sur « Affecter ce club ». Un club marqué
                « hors saison » est ajouté automatiquement aux clubs autorisés. Le logo envoyé s’affiche
                devant le nom du player dans le classement de ce championnat.
              </p>
              {participants.length === 0 ? (
                <Empty>Ajoutez d’abord des participants.</Empty>
              ) : (
                <div className="csf-card csf-form">
                  {participants.map((participation) => {
                    const nickname = participation.nickname || 'Player';
                    const currentClubId = participation.club_id ?? '';
                    return (
                      <div
                        key={participation.participation_id}
                        id={`participant-${participation.participation_id}`}
                        className="csf-participant"
                        data-csf-tour="admin-participant"
                      >
                        <div className="csf-participant__head">
                          <CsfLogo path={participation.logo_path} name={nickname} size="lg" />
                          <div>
                            <div className="csf-participant__name">{nickname}</div>
                            <div className="csf-small csf-muted">
                              {participation.club_name ? `Club : ${participation.club_name}` : 'Aucun club affecté'}
                              {participation.community_code ? ` · ${participation.community_code}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="csf-participant__body">
                          {!seasonLocked ? (
                          <>
                          <div className="csf-participant__block" data-csf-tour="admin-participant-club">
                            <div className="csf-kicker">Club du championnat</div>
                            <ActionForm className="csf-row" action={setParticipationClubAction}>
                              <input type="hidden" name="seasonId" value={selectedSeason.id} />
                              <input type="hidden" name="participationId" value={participation.participation_id} />
                              <label className="csf-label" htmlFor={`club-${participation.participation_id}`}>
                                Club de {nickname}
                              </label>
                              <select
                                className="csf-select"
                                id={`club-${participation.participation_id}`}
                                name="clubId"
                                defaultValue={currentClubId}
                                style={{ maxWidth: 280 }}
                              >
                                <option value="">Sans club</option>
                                {clubs.map((club) => {
                                  const takenByOther = club.held_by && club.held_by !== participation.participation_id
                                    ? club.held_by_nickname
                                    : null;
                                  return (
                                    <option key={club.club_id} value={club.club_id} disabled={Boolean(takenByOther)}>
                                      {club.name}
                                      {club.authorized ? '' : ' · hors saison'}
                                      {takenByOther ? ` · déjà pris (${takenByOther})` : ''}
                                    </option>
                                  );
                                })}
                              </select>
                              <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Affecter ce club</button>
                            </ActionForm>
                            {currentClubId ? (
                              <ActionForm action={setParticipationClubAction}>
                                <input type="hidden" name="seasonId" value={selectedSeason.id} />
                                <input type="hidden" name="participationId" value={participation.participation_id} />
                                <input type="hidden" name="clubId" value="" />
                                <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Retirer le club</button>
                              </ActionForm>
                            ) : null}
                          </div>
                          <div className="csf-participant__block" data-csf-tour="admin-participant-logo">
                            <div className="csf-kicker">Logo du championnat</div>
                            <ParticipationLogoUploader
                              participationId={participation.participation_id}
                              seasonId={selectedSeason.id}
                              name={nickname}
                              currentPath={participation.logo_path}
                            />
                          </div>
                          </>
                          ) : null}
                          {session.isPrincipal && !seasonLocked ? (
                            <div className="csf-participant__block" data-csf-tour="admin-participant-replace">
                              <div className="csf-kicker">Remplacer le player</div>
                              <ActionForm className="csf-row" action={replaceParticipantAction}>
                                <input type="hidden" name="seasonId" value={selectedSeason.id} />
                                <input type="hidden" name="participationId" value={participation.participation_id} />
                                <select className="csf-select" name="memberId" defaultValue="" required style={{ maxWidth: 220 }}>
                                  <option value="">Player entrant…</option>
                                  {(members ?? [])
                                    .filter((member) => !selectedIds.has(member.id))
                                    .map((member) => (
                                      <option key={member.id} value={member.id}>
                                        {member.nickname} · {member.community_code}
                                      </option>
                                    ))}
                                </select>
                                <input className="csf-input" name="reason" placeholder="Motif (départ, indisponibilité…)" required style={{ maxWidth: 240 }} />
                                <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Remplacer</button>
                              </ActionForm>
                              <p className="csf-hint">
                                Le club, le logo et les statistiques restent attachés à l’équipe ; seul le player change.
                              </p>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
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
                          <ActionForm className="csf-row" action={declareForfeitAction}>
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
