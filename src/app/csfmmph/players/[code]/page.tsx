import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import { CareerChart, type CareerChartPoint } from '@/components/csfmmph/CareerChart';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { AdminStar } from '@/components/csfmmph/AdminStar';
import { CsfLogo, Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { TrophyCabinet } from '@/components/csfmmph/TrophyCabinet';
import { TrophyGlyph } from '@/components/csfmmph/TrophyGlyph';
import { PlayerCardShare } from '@/components/csfmmph/PlayerCardShare';
import { buildCabinet, type CabinetAward } from '@/lib/csfmmph/cabinet';
import { isFinalAward } from '@/lib/csfmmph/finals';
import { LEGACY_HONOUR_SELECT, countLegacyFinals, countLegacyTitles, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';
import { loadFinalIndex } from '@/server/csfmmph/finals';
import { memberAccentStyle } from '@/lib/csfmmph/accent';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import type { CsfChampionship, CsfSeason } from '@/lib/csfmmph/types';
import { getMemberByCode, listAdminBadges } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import { csfPublicClient } from '@/server/csfmmph/client';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const member = await getMemberByCode(code);
  const title = member ? `${member.nickname} — palmarès et histoire` : 'Player';
  const description = member
    ? `Palmarès, statistiques, trophées et chronologie de ${member.nickname} dans la CSFMMPH.`
    : 'Profil public d’un player CSFMMPH.';
  return {
    title,
    description,
    alternates: { canonical: `/csfmmph/players/${code}` },
    openGraph: { type: 'profile', title, description, url: `/csfmmph/players/${code}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function PlayerPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const member = await getMemberByCode(code);
  if (!member) notFound();

  const db = csfPublicClient();
  if (!db) notFound();

  const [{ data: participations }, { data: awards }, { data: honours }, { data: editionAwards }, { data: events }, { data: records }, { data: hof }, badges] = await Promise.all([
    db.from('csf_participations').select('*').eq('member_id', member.id).order('joined_at', { ascending: false }),
    db.from('csf_trophy_awards').select('id, awarded_at, season_id, csf_trophies(code, name, category), csf_seasons(label, csf_championships(name, slug, kind))').eq('member_id', member.id).order('awarded_at', { ascending: false }),
    db.from('csf_legacy_honours').select(LEGACY_HONOUR_SELECT).eq('member_id', member.id).order('created_at', { ascending: true }),
    db.from('csf_edition_awards').select('id, edition_no, value, details, created_at, csf_trophies(code, name, category)').eq('member_id', member.id).order('created_at', { ascending: false }),
    db.from('csf_member_events').select('*').eq('member_id', member.id).order('occurred_at', { ascending: false }).limit(40),
    db.from('csf_records').select('*').eq('holder_member_id', member.id),
    db.from('csf_hall_of_fame').select('*').eq('member_id', member.id),
    listAdminBadges(),
  ]);

  const session = await getCsfSession();
  const canManageHonours = session?.isPrincipal ?? false;
  const seasonIds = (participations ?? []).map((p) => p.season_id);
  const { data: seasons } = seasonIds.length
    ? await db.from('csf_seasons').select('*').in('id', seasonIds)
    : { data: [] as CsfSeason[] };
  const seasonMap = new Map(((seasons ?? []) as CsfSeason[]).map((s) => [s.id, s]));

  const championshipIds = Array.from(new Set(((seasons ?? []) as CsfSeason[]).map((s) => s.championship_id)));
  const { data: championships } = championshipIds.length
    ? await db.from('csf_championships').select('id, name, slug').in('id', championshipIds)
    : { data: [] as Pick<CsfChampionship, 'id' | 'name' | 'slug'>[] };
  const championshipMap = new Map((championships ?? []).map((c) => [c.id, c]));

  const participationIds = (participations ?? []).map((p) => p.id);
  const [{ data: liveStats }, { data: finalStats }] = await Promise.all([
    participationIds.length
      ? db.from('csf_participation_stats').select('*').in('participation_id', participationIds)
      : Promise.resolve({ data: [] }),
    participationIds.length
      ? db.from('csf_season_stats').select('*').in('participation_id', participationIds)
      : Promise.resolve({ data: [] }),
  ]);

  const totals = (liveStats ?? []).reduce(
    (acc, row) => ({
      played: acc.played + Number(row.played ?? 0),
      wins: acc.wins + Number(row.wins ?? 0),
      draws: acc.draws + Number(row.draws ?? 0),
      losses: acc.losses + Number(row.losses ?? 0),
      goals: acc.goals + Number(row.goals_for ?? 0),
    }),
    { played: 0, wins: 0, draws: 0, losses: 0, goals: 0 },
  );
  const winRate = totals.played > 0 ? Math.round((totals.wins / totals.played) * 100) : 0;
  const legacyHonours = (honours ?? []) as unknown as LegacyHonour[];
  const titles =
    (awards ?? []).filter((a) => (a.csf_trophies as { category?: string } | null)?.category === 'title').length +
    countLegacyTitles(legacyHonours);
  const finalIndex = await loadFinalIndex(db, {
    seasonIds: (awards ?? []).map((award) => award.season_id),
    championshipIds: legacyHonours.map((honour) => honour.championship_id),
  });
  const cabinetAwards: CabinetAward[] = ((awards ?? []) as unknown as {
    id: string;
    awarded_at: string | null;
    csf_trophies: CabinetAward['trophy'];
    csf_seasons: (CabinetAward['season'] & { csf_championships?: CabinetAward['championship'] }) | null;
  }[]).map((award) => ({
    id: award.id,
    awarded_at: award.awarded_at,
    trophy: award.csf_trophies,
    season: award.csf_seasons ? { label: award.csf_seasons.label } : null,
    championship: award.csf_seasons?.csf_championships ?? null,
  }));
  // Les distinctions d'édition (Soulier d'Or, meilleure défense CSFMMPH) vivent
  // dans leur propre armoire : elles ne se rattachent à aucun championnat.
  for (const award of (editionAwards ?? []) as unknown as {
    id: string;
    edition_no: string;
    created_at: string;
    csf_trophies: CabinetAward['trophy'];
  }[]) {
    cabinetAwards.push({
      id: award.id,
      awarded_at: award.created_at,
      trophy: award.csf_trophies,
      season: { label: award.edition_no },
      championship: { name: 'CSFMMPH', slug: null, kind: 'global' },
    });
  }
  const cabinet = buildCabinet(legacyHonours, cabinetAwards);
  const distinctions = cabinet.reduce((total, entry) => total + entry.honours, 0);

  const finals =
    (awards ?? []).filter((award) =>
      isFinalAward(
        { season_id: award.season_id, csf_trophies: award.csf_trophies as { category?: string } | null },
        finalIndex,
      ),
    ).length + countLegacyFinals(legacyHonours, finalIndex);

  const careerBySeason = new Map<string, CareerChartPoint>();
  const seasonEntryCount = new Map<string, number>();
  for (const participation of participations ?? []) {
    const season = seasonMap.get(participation.season_id);
    if (!season) continue;
    const final = (finalStats ?? []).find((row) => row.participation_id === participation.id);
    const live = (liveStats ?? []).find((row) => row.participation_id === participation.id);
    const row = final ?? live;
    if (!row) continue;
    const count = (seasonEntryCount.get(season.id) ?? 0) + 1;
    seasonEntryCount.set(season.id, count);
    const existing = careerBySeason.get(season.id);
    if (existing) {
      existing.played += Number(row.played ?? 0);
      existing.wins += Number(row.wins ?? 0);
      existing.draws += Number(row.draws ?? 0);
      existing.losses += Number(row.losses ?? 0);
      existing.goalsFor += Number(row.goals_for ?? 0);
      existing.goalsAgainst += Number(row.goals_against ?? 0);
      existing.points += Number(row.points ?? 0);
      existing.position = count === 1 ? final?.position ?? null : null;
      continue;
    }
    careerBySeason.set(season.id, {
      seasonId: season.id,
      label: season.label,
      played: Number(row.played ?? 0),
      wins: Number(row.wins ?? 0),
      draws: Number(row.draws ?? 0),
      losses: Number(row.losses ?? 0),
      goalsFor: Number(row.goals_for ?? 0),
      goalsAgainst: Number(row.goals_against ?? 0),
      points: Number(row.points ?? 0),
      position: final?.position ?? null,
    });
  }
  const careerPoints = [...careerBySeason.values()].sort((a, b) => {
    const left = seasonMap.get(a.seasonId)?.start_date ?? '';
    const right = seasonMap.get(b.seasonId)?.start_date ?? '';
    return left.localeCompare(right);
  });

  return (
    <>
      <section className="csf-cinema csf-player-hero csf-profile" data-spotlight style={memberAccentStyle(member.community_code)}>
        <span className="csf-profile__aura" aria-hidden />
        <div className="csf-cinema__inner">
          <Breadcrumbs items={[{ href: '/csfmmph/players', label: 'Players' }, { label: member.nickname }]} />
          <div className="csf-cinema__grid">
            <div className="csf-profile__identity">
              <span className="csf-profile__avatar">
                <span className="csf-profile__halo" aria-hidden />
                <CsfLogo path={member.avatar_path} name={member.nickname} bucket={CSF_BUCKETS.avatars} size="xl" />
                <AdminStar role={badges[member.id]} size="lg" overlay />
              </span>
              <div className="csf-profile__id">
                <div className="csf-kicker">Player CSFMMPH</div>
                <h1 className="csf-profile__name">{member.nickname}</h1>
                <div className="csf-profile__facts">
                  <span className="csf-profile__code">{member.community_code}</span>
                  <span>Membre depuis {formatDate(member.joined_at)}</span>
                  {member.full_name ? <span>{member.full_name}</span> : null}
                </div>
                {member.bio ? <p className="csf-profile__bio">{member.bio}</p> : null}
                <div className="csf-row" style={{ marginTop: 16 }}>
                  <ShareLinks
                    url={csfAbsoluteUrl(`/csfmmph/players/${member.community_code}`)}
                    title={`${member.nickname} — palmarès et histoire`}
                    text={`Découvrez la carrière de ${member.nickname} sur CSFMMPH.`}
                    label="Partager le profil"
                  />
                </div>
              </div>
            </div>

            <aside className="csf-pcard">
              <div className="csf-pcard__top">
                <span className="csf-ring" style={{ ['--ring' as string]: String(winRate) }}>
                  <span className="csf-ring__value">{winRate}</span>
                </span>
                <div className="csf-pcard__id">
                  <div className="csf-kicker">Taux de victoire</div>
                  <h2 className="csf-pcard__name">{totals.wins} / {totals.played}</h2>
                  <span className="csf-pcard__code">{titles} titre{titles > 1 ? 's' : ''}</span>
                </div>
              </div>
              <div className="csf-pcard__stats">
                <span className="csf-pcard__stat"><b>{totals.goals}</b><span>Buts</span></span>
                <span className="csf-pcard__stat"><b>{finals}</b><span>Finales</span></span>
                <span className="csf-pcard__stat"><b>{participations?.length ?? 0}</b><span>Ligues</span></span>
                <span className="csf-pcard__stat"><b>{totals.draws}</b><span>Nuls</span></span>
              </div>
            </aside>
          </div>
        </div>
        <div className="csf-cinema__kpis">
          <div className="csf-kpi"><b className="csf-kpi__value" data-count>{participations?.length ?? 0}</b><span className="csf-kpi__label">Championnats</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count>{totals.played}</b><span className="csf-kpi__label">Matchs</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count>{totals.wins}</b><span className="csf-kpi__label">Victoires</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count>{totals.goals}</b><span className="csf-kpi__label">Buts</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count>{titles}</b><span className="csf-kpi__label">Titres</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count>{distinctions}</b><span className="csf-kpi__label">Distinctions</span></div>
        </div>
      </section>

      {cabinet.length > 0 ? (
        <section className="csf-section csf-legend-section" data-reveal="fade">
          <div className="csf-legend-banner" data-legend>
            <span className="csf-legend-banner__sweep" aria-hidden />
            <span className="csf-legend-banner__spark csf-legend-banner__spark--one" aria-hidden />
            <span className="csf-legend-banner__spark csf-legend-banner__spark--two" aria-hidden />
            <span className="csf-legend-banner__crown" aria-hidden>
              <TrophyGlyph name="Champion" size={24} />
            </span>
            <div className="csf-legend-banner__copy">
              <div className="csf-kicker">Carte de légende</div>
              <h2 className="csf-legend-banner__title">
                {member.nickname}, {titles > 1 ? `${titles} titres au sommet.` : titles === 1 ? 'un titre au sommet.' : 'une histoire à raconter.'}
              </h2>
              <p className="csf-legend-banner__text">
                Téléchargez ses réalisations dans une carte dorée, prête à partager.
              </p>
            </div>
            <div className="csf-legend-banner__action">
              <PlayerCardShare code={member.community_code} nickname={member.nickname} />
            </div>
          </div>
        </section>
      ) : null}

      <section className="csf-section">
        <SectionHead
          kicker="Palmarès"
          title="Trophées et distinctions"
          id="palmares"
          action={canManageHonours ? (
            <Link href={`/csfmmph/admin/palmares?member=${member.id}`} className="csf-btn csf-btn--ghost csf-btn--sm">
              Ajouter un titre historique
            </Link>
          ) : undefined}
        />
        {cabinet.length === 0 ? (
          <Empty title="Le palmarès commence ici.">Aucun trophée pour le moment. Le palmarès se construit à la clôture des saisons.</Empty>
        ) : (
          <>
            <TrophyCabinet entries={cabinet} />
            {legacyHonours.length > 0 ? (
              <p className="csf-small csf-muted csf-showcase__note">
                Les pièces cerclées d’or ont été gagnées avant l’ouverture de la plateforme, vérifiées par la direction.
              </p>
            ) : null}
          </>
        )}
      </section>

      {careerPoints.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Graphiques" title="Progression saison par saison" id="progression" />
          <CareerChart points={careerPoints} />
        </section>
      ) : null}

      <div className="csf-grid csf-grid--2">
        <section className="csf-section">
          <SectionHead kicker="Statistiques" title="Bilan sportif" id="statistiques" />
          <div className="csf-stats">
            <div className="csf-stat"><b>{totals.played}</b><span>Joués</span></div>
            <div className="csf-stat"><b>{totals.wins}</b><span>Victoires</span></div>
            <div className="csf-stat"><b>{totals.draws}</b><span>Nuls</span></div>
            <div className="csf-stat"><b>{totals.losses}</b><span>Défaites</span></div>
            <div className="csf-stat"><b>{totals.goals}</b><span>Buts marqués</span></div>
            <div className="csf-stat"><b>{winRate}%</b><span>Réussite</span></div>
          </div>
          {hof && hof.length > 0 ? (
            <div className="csf-card csf-card--gold">
              <div className="csf-crown">Hall of Fame</div>
              <div className="csf-card-title">Membre intronisé</div>
              {hof.map((entry) => (
                <p key={entry.id} className="csf-card-text">
                  {entry.category} · {entry.induction_year} — {entry.justification}
                </p>
              ))}
            </div>
          ) : null}
        </section>

        <section className="csf-section">
          <SectionHead kicker="Records" title="Records détenus" />
          {!records || records.length === 0 ? (
            <Empty title="Aucun record détenu.">Les records personnels apparaîtront avec les résultats validés.</Empty>
          ) : (
            <div className="csf-section">
              {records.map((record) => (
                <div key={record.id} className="csf-card">
                  <div className="csf-card-head">
                    <span className="csf-card-title">{record.label}</span>
                    <span className="csf-badge csf-badge--gold">{Number(record.value)} {record.unit ?? ''}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="csf-section">
        <SectionHead kicker="Historique" title="Participations" id="historique" />
        {!participations || participations.length === 0 ? (
          <Empty title="Aucune participation enregistrée.">Les championnats rejoints apparaîtront ici avec leurs statistiques.</Empty>
        ) : (
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr>
                  <th scope="col">Saison</th>
                  <th scope="col">Championnat</th>
                  <th scope="col">Statut</th>
                  <th scope="col" className="num">Position</th>
                  <th scope="col" className="num">J</th>
                  <th scope="col" className="num">V</th>
                  <th scope="col" className="num">N</th>
                  <th scope="col" className="num">D</th>
                  <th scope="col" className="num">Buts</th>
                </tr>
              </thead>
              <tbody>
                {participations.map((participation) => {
                  const season = seasonMap.get(participation.season_id);
                  const championship = season ? championshipMap.get(season.championship_id) : null;
                  const final = (finalStats ?? []).find((row) => row.participation_id === participation.id);
                  const live = (liveStats ?? []).find((row) => row.participation_id === participation.id);
                  return (
                    <tr key={participation.id}>
                      <td className="csf-cell-team">
                        <Link className="csf-team" href={`/csfmmph/seasons/${participation.season_id}`}>
                          <span className="csf-team-name">{season?.label ?? '—'}</span>
                        </Link>
                      </td>
                      <td data-label="Championnat">
                        {championship ? (
                          <Link href={`/csfmmph/championships/${championship.slug}`} className="csf-gold csf-small">
                            {championship.name}
                          </Link>
                        ) : '—'}
                      </td>
                      <td data-label="Statut"><StatusBadge status={season?.status ?? 'active'} /></td>
                      <td className="num" data-label="Position">{final?.position ?? '—'}</td>
                      <td className="num" data-label="Joués">{live?.played ?? final?.played ?? 0}</td>
                      <td className="num" data-label="Victoires">{live?.wins ?? final?.wins ?? 0}</td>
                      <td className="num" data-label="Nuls">{live?.draws ?? final?.draws ?? 0}</td>
                      <td className="num" data-label="Défaites">{live?.losses ?? final?.losses ?? 0}</td>
                      <td className="num" data-label="Buts">{live?.goals_for ?? final?.goals_for ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="csf-section">
        <SectionHead kicker="Évolution" title="Chronologie de la carrière" id="evolution" />
        {!events || events.length === 0 ? (
          <Empty title="La chronologie est encore vide.">Chaque première inscription, victoire et distinction sera consignée ici.</Empty>
        ) : (
          <ul className="csf-timeline">
            {events.map((event) => (
              <li key={event.id}>
                <div className="csf-timeline-date">{formatDate(event.occurred_at)}</div>
                <div className="csf-timeline-title">{event.label}</div>
                {event.description ? <div className="csf-small csf-muted">{event.description}</div> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
