import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ParticipationLogoUploader } from '@/components/csfmmph/ParticipationLogoUploader';
import { CsfLogo, Empty, SectionHead, StandingsTable, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import type { CsfChampionship, CsfClub, CsfSeason, CsfStandingRow } from '@/lib/csfmmph/types';
import { getSeasonStandings } from '@/server/csfmmph/data';
import { csfServerClient } from '@/server/csfmmph/client';
import { canManageChampionship, requireCsfMember } from '@/server/csfmmph/session';
import {
  closeSeasonAction,
  correctResultAction,
  declareForfeitAction,
  generateFixturesAction,
  openRegistrationAction,
  seedKnockoutAction,
  setParticipantsAction,
  submitResultAction,
  validateResultAction,
} from '../../../actions';
import {
  generatePhaseAction,
  placePendingQualificationsAction,
  setParticipationClubAction,
  setSeasonClubsAction,
} from '../../../competition-actions';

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
  const [{ data: championship }, { data: seasons }, { data: members }, { data: clubs }] = await Promise.all([
    supabase.from('csf_championships').select('*').eq('id', id).maybeSingle(),
    supabase.from('csf_seasons').select('*').eq('championship_id', id).order('label', { ascending: false }),
    supabase.from('csf_members').select('*').eq('status', 'active').order('nickname'),
    supabase.from('csf_clubs').select('*').eq('active', true).order('name'),
  ]);
  const clubList = clubs ?? [];

  if (!championship) notFound();
  const championshipRow = championship as CsfChampionship;
  const seasonList = (seasons ?? []) as CsfSeason[];
  const selectedSeason = seasonList.find((s) => s.id === seasonParam) ?? seasonList[0] ?? null;

  let participations: Array<Record<string, unknown>> = [];
  let matches: Array<Record<string, unknown>> = [];
  let results = new Map<string, { home_score: number; away_score: number }>();
  let standings: CsfStandingRow[] = [];
  let assets = new Map<string, string>();
  let phases: Array<Record<string, unknown>> = [];
  let seasonClubs: CsfClub[] = [];

  if (selectedSeason) {
    const [{ data: parts }, { data: matchRows }, standingsRows, { data: phaseRows }, { data: seasonClubRows }] = await Promise.all([
      supabase.from('csf_participations').select('*, csf_members(nickname, community_code)').eq('season_id', selectedSeason.id),
      supabase.from('csf_matches').select('*').eq('season_id', selectedSeason.id).order('matchday', { ascending: true, nullsFirst: false }),
      getSeasonStandings(selectedSeason.id),
      supabase.from('csf_season_phases').select('*').eq('season_id', selectedSeason.id).order('ordinal'),
      supabase.from('csf_season_clubs').select('club_id, csf_clubs(*)').eq('season_id', selectedSeason.id).eq('active', true),
    ]);
    phases = phaseRows ?? [];
    seasonClubs = (seasonClubRows ?? [])
      .map((row) => (row as unknown as { csf_clubs?: CsfClub | null }).csf_clubs)
      .filter((club): club is CsfClub => Boolean(club))
      .sort((a, b) => a.name.localeCompare(b.name));
    participations = parts ?? [];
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

    const assetIds = participations.map((p) => p.logo_asset_id).filter(Boolean) as string[];
    if (assetIds.length > 0) {
      const { data: assetRows } = await supabase
        .from('csf_participation_assets')
        .select('id, storage_path')
        .in('id', assetIds);
      assets = new Map((assetRows ?? []).map((a) => [a.id as string, a.storage_path as string]));
    }
  }

  const participationMap = new Map(participations.map((p) => [p.id as string, p]));
  const seasonClubIds = new Set(seasonClubs.map((club) => club.id));
  const clubHolders = new Map<string, string>();
  for (const participation of participations) {
    const clubId = participation.club_id as string | null;
    if (!clubId) continue;
    const member = participation.csf_members as { nickname?: string } | null;
    clubHolders.set(clubId, member?.nickname ?? 'Player');
  }
  const selectedIds = new Set(participations.map((p) => p.member_id as string));
  const sideName = (participationId: string | null) => {
    if (!participationId) return 'À déterminer';
    const participation = participationMap.get(participationId);
    const member = participation?.csf_members as { nickname?: string } | null;
    return member?.nickname ?? 'Player';
  };
  const sideLogo = (participationId: string | null) => {
    if (!participationId) return null;
    const participation = participationMap.get(participationId);
    return participation?.logo_asset_id ? assets.get(participation.logo_asset_id as string) ?? null : null;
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
      <nav className="csf-jump-nav" aria-label="Sections de la gestion" data-csf-tour="admin-season-jump">
        <a href="#participants">Clubs et logos</a>
        <a href="#clubs">Clubs autorisés</a>
        <a href="#classement">Classement</a>
        <a href="#matchs">Matchs</a>
      </nav>
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="season-panel">
        <SectionHead kicker="Saisons" title="Choisir une saison" />
        {seasonList.length === 0 ? (
          <Empty>Aucune saison. Lancez le cycle depuis la page Saison.</Empty>
        ) : (
          <div className="csf-row">
            {seasonList.map((season) => (
              <Link
                key={season.id}
                href={`/csfmmph/admin/championships/${id}?season=${season.id}`}
                className={`csf-btn ${selectedSeason?.id === season.id ? 'csf-btn--gold' : 'csf-btn--ghost'} csf-btn--sm`}
              >
                {season.label}
              </Link>
            ))}
          </div>
        )}
      </section>

      {selectedSeason ? (
        <>
          <section className="csf-card">
            <div className="csf-spread">
              <div>
                <div className="csf-kicker">Saison sélectionnée</div>
                <h2 className="csf-h2">{selectedSeason.label}</h2>
                <p className="csf-small csf-muted">
                  {formatDate(selectedSeason.start_date)} → {formatDate(selectedSeason.end_date)} ·{' '}
                  {selectedSeason.participant_count} participants · {selectedSeason.match_count} matchs
                </p>
              </div>
              <StatusBadge status={selectedSeason.status} />
            </div>
            <div className="csf-actions">
              <Link href={`/csfmmph/seasons/${selectedSeason.id}`} className="csf-btn csf-btn--ghost csf-btn--sm">Vue publique</Link>
              <form action={openRegistrationAction}>
                <input type="hidden" name="seasonId" value={selectedSeason.id} />
                <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Ouvrir les inscriptions</button>
              </form>
              <form action={generateFixturesAction}>
                <input type="hidden" name="seasonId" value={selectedSeason.id} />
                <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Générer le calendrier</button>
              </form>
              {seasonKind === 'groups_knockout' && !hasKnockout ? (
                groupReady ? (
                  <form action={seedKnockoutAction}>
                    <input type="hidden" name="seasonId" value={selectedSeason.id} />
                    <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Générer les phases finales</button>
                  </form>
                ) : (
                  <span className="csf-small csf-muted">Validez tous les matchs de groupe pour générer les phases finales.</span>
                )
              ) : null}
              {session.isPrincipal ? (
                <form action={closeSeasonAction}>
                  <input type="hidden" name="seasonId" value={selectedSeason.id} />
                  <button className="csf-btn csf-btn--danger csf-btn--sm" type="submit">Clôturer la saison</button>
                </form>
              ) : null}
            </div>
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
                      <form action={generatePhaseAction}>
                        <input type="hidden" name="seasonId" value={selectedSeason.id} />
                        <input type="hidden" name="phaseId" value={phase.id as string} />
                        <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">
                          {phaseMatches.length > 0 ? 'Régénérer la phase' : 'Générer la phase'}
                        </button>
                      </form>
                    </div>
                  );
                })}
              </div>
              <form action={placePendingQualificationsAction} style={{ marginTop: 12 }}>
                <input type="hidden" name="targetSeasonId" value={selectedSeason.id} />
                <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Placer les qualifications en attente</button>
              </form>
            </section>
          ) : null}

          <div className="csf-grid">
            <section className="csf-section">
              <SectionHead kicker="Participants" title="Sélection des players" />
              <form className="csf-card csf-form" action={setParticipantsAction}>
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
              </form>
            </section>

            <section className="csf-section" data-csf-tour="admin-participants">
              <SectionHead kicker="Étape 1 · Club et logo" title="Identité de chaque player" id="participants" />
              <p className="csf-hint">
                Choisissez le club du player dans la liste des clubs autorisés de cette saison, puis cliquez sur
                « Affecter ce club ». Pour le logo, cliquez sur « Choisir une image » : elle ne s’affiche que dans
                ce championnat.
              </p>
              {participations.length === 0 ? (
                <Empty>Ajoutez d’abord des participants.</Empty>
              ) : (
                <div className="csf-card csf-form">
                  {seasonClubs.length === 0 ? (
                    <p className="csf-hint">
                      Aucun club n’est encore autorisé dans cette saison : cochez-en dans « Clubs autorisés »
                      plus bas pour pouvoir en affecter un.
                    </p>
                  ) : null}
                  {participations.map((participation) => {
                    const member = participation.csf_members as { nickname?: string } | null;
                    const nickname = member?.nickname ?? 'Player';
                    const currentClubId = String(participation.club_id ?? '');
                    const currentClub = seasonClubs.find((club) => club.id === currentClubId);
                    return (
                      <div
                        key={participation.id as string}
                        id={`participant-${participation.id}`}
                        className="csf-participant"
                        data-csf-tour="admin-participant"
                      >
                        <div className="csf-participant__head">
                          <CsfLogo path={sideLogo(participation.id as string)} name={nickname} size="lg" />
                          <div>
                            <div className="csf-participant__name">{nickname}</div>
                            <div className="csf-small csf-muted">
                              {currentClub ? `Club : ${currentClub.name}` : 'Aucun club affecté'}
                            </div>
                          </div>
                        </div>
                        <div className="csf-participant__body">
                          <div className="csf-participant__block" data-csf-tour="admin-participant-club">
                            <div className="csf-kicker">Club du championnat</div>
                            <form className="csf-row" action={setParticipationClubAction}>
                              <input type="hidden" name="seasonId" value={selectedSeason.id} />
                              <input type="hidden" name="participationId" value={participation.id as string} />
                              <label className="csf-label" htmlFor={`club-${participation.id}`}>
                                Club de {nickname}
                              </label>
                              <select
                                className="csf-select"
                                id={`club-${participation.id}`}
                                name="clubId"
                                defaultValue={currentClubId}
                                style={{ maxWidth: 260 }}
                              >
                                <option value="">Sans club</option>
                                {seasonClubs.map((club) => {
                                  const holder = clubHolders.get(club.id);
                                  const mine = currentClubId === club.id;
                                  return (
                                    <option key={club.id} value={club.id} disabled={Boolean(holder) && !mine}>
                                      {club.name}{holder && !mine ? ` · déjà pris (${holder})` : ''}
                                    </option>
                                  );
                                })}
                              </select>
                              <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Affecter ce club</button>
                            </form>
                            {currentClubId ? (
                              <form action={setParticipationClubAction}>
                                <input type="hidden" name="seasonId" value={selectedSeason.id} />
                                <input type="hidden" name="participationId" value={participation.id as string} />
                                <input type="hidden" name="clubId" value="" />
                                <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Retirer le club</button>
                              </form>
                            ) : null}
                          </div>
                          <div className="csf-participant__block" data-csf-tour="admin-participant-logo">
                            <div className="csf-kicker">Logo du championnat</div>
                            <ParticipationLogoUploader
                              participationId={participation.id as string}
                              seasonId={selectedSeason.id}
                              name={nickname}
                              currentPath={sideLogo(participation.id as string)}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <section className="csf-section" data-csf-tour="admin-season-clubs">
            <SectionHead kicker="Étape 2 · Catalogue" title="Clubs autorisés dans cette saison" id="clubs" />
            <form className="csf-card csf-form" action={setSeasonClubsAction}>
              <input type="hidden" name="seasonId" value={selectedSeason.id} />
              <p className="csf-hint">
                {seasonClubIds.size} club(s) autorisé(s). Chaque club ne peut être attribué qu’à un seul player.
                Modifiable tant que le calendrier n’est pas généré ; un club déjà attribué ne peut pas être retiré.
              </p>
              <div className="csf-section" style={{ maxHeight: 320, overflowY: 'auto' }}>
                {clubList.map((club) => (
                  <label key={club.id} className="csf-check">
                    <input type="checkbox" name="clubIds" value={club.id} defaultChecked={seasonClubIds.has(club.id)} />
                    <span>
                      {club.name}
                      {club.league_name ? <span className="csf-small csf-muted"> · {club.league_name}</span> : null}
                      {clubHolders.has(club.id) ? <span className="csf-small csf-muted"> · pris par {clubHolders.get(club.id)}</span> : null}
                    </span>
                  </label>
                ))}
              </div>
              <button className="csf-btn csf-btn--ghost" type="submit">Enregistrer les clubs autorisés</button>
            </form>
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

                      {status === 'scheduled' || status === 'pending' || status === 'postponed' ? (
                        <form className="csf-row" action={submitResultAction}>
                          <input type="hidden" name="matchId" value={matchId} />
                          <input type="hidden" name="seasonId" value={selectedSeason.id} />
                          <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="homeScore" placeholder="Dom." required />
                          <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="awayScore" placeholder="Ext." required />
                          <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="homePenalties" placeholder="Tab. D" />
                          <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="awayPenalties" placeholder="Tab. E" />
                          <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Soumettre</button>
                        </form>
                      ) : null}

                      {status === 'submitted' ? (
                        <div className="csf-row">
                          <form action={validateResultAction}>
                            <input type="hidden" name="matchId" value={matchId} />
                            <input type="hidden" name="seasonId" value={selectedSeason.id} />
                            <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Valider</button>
                          </form>
                          <form className="csf-row" action={declareForfeitAction}>
                            <input type="hidden" name="matchId" value={matchId} />
                            <input type="hidden" name="seasonId" value={selectedSeason.id} />
                            <select className="csf-select" name="winnerId" style={{ maxWidth: 190 }} required>
                              <option value="">Vainqueur…</option>
                              <option value={homeId ?? ''}>{sideName(homeId)}</option>
                              <option value={awayId ?? ''}>{sideName(awayId)}</option>
                            </select>
                            <input className="csf-input" name="reason" placeholder="Motif du forfait" required style={{ maxWidth: 200 }} />
                            <button className="csf-btn csf-btn--danger csf-btn--sm" type="submit">Forfait</button>
                          </form>
                        </div>
                      ) : null}

                      {status === 'validated' ? (
                        <details>
                          <summary className="csf-small csf-gold" style={{ cursor: 'pointer' }}>Corriger le résultat</summary>
                          <form className="csf-row" action={correctResultAction} style={{ marginTop: 10 }}>
                            <input type="hidden" name="matchId" value={matchId} />
                            <input type="hidden" name="seasonId" value={selectedSeason.id} />
                            <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="homeScore" required />
                            <input className="csf-input" style={{ maxWidth: 90 }} type="number" min={0} name="awayScore" required />
                            <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="homePenalties" placeholder="Tab. D" />
                            <input className="csf-input" style={{ maxWidth: 80 }} type="number" min={0} name="awayPenalties" placeholder="Tab. E" />
                            <input className="csf-input" name="reason" placeholder="Justification obligatoire" required />
                            <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Corriger</button>
                          </form>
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
