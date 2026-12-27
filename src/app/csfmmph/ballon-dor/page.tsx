import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { Empty, SectionHead } from '@/components/csfmmph/ui';
import { Ballot } from '@/components/csfmmph/ballon-dor/Ballot';
import { TopPlayersShare } from '@/components/csfmmph/TopPlayersShare';
import { LiveTopRatings } from '@/components/csfmmph/LiveTopRatings';
import { FINAL_SCORE_FORMULA } from '@/lib/csfmmph/ballon-dor';
import { ratingRows } from '@/lib/csfmmph/rating-list';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { loadBallonDorPage, loadBallotContext, loadNomineeSeasonStats, loadNominees } from '@/server/csfmmph/ballon-dor';
import { loadEditionNoForSeason, loadMemberHonours } from '@/server/csfmmph/edition-awards';
import { getCsfSession } from '@/server/csfmmph/session';

export const metadata: Metadata = {
  title: 'Ballon d’Or',
  description:
    'Le Ballon d’Or CSFMMPH : vingt nommés, le top 3 de chaque player, le vote des ADM, un lauréat par saison.',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'En préparation',
  voting: 'Vote des players',
  admin_voting: 'Vote des ADM',
  closed: 'Dépouillement',
  published: 'Publié',
  cancelled: 'Annulée',
};

function dateLabel(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));
}

export default async function BallonDorPage() {
  const [{ current, history, nominees, leagues, scopeLabel }, session, { moves }] = await Promise.all([
    loadBallonDorPage(),
    getCsfSession(),
    loadNominees(),
  ]);

  const votingPhase = current?.status === 'voting' || current?.status === 'admin_voting';
  const context = current && votingPhase && session
    ? await loadBallotContext(session.member.id, { id: current.id, status: current.status })
    : null;

  const winner = current?.status === 'published' && current.ranking.length > 0 ? current.ranking[0] : null;
  const nomineeStats = current
    ? await loadNomineeSeasonStats(current.candidates.map((candidate) => candidate.memberId))
    : new Map();
  const nomineeHonours = current
    ? await loadMemberHonours(
        current.candidates.map((candidate) => candidate.memberId),
        await loadEditionNoForSeason(current.anchorSeasonId),
      )
    : new Map();
  const clubByMember = new Map<string, string | null>();
  for (const candidate of nominees) {
    if (candidate.memberId) clubByMember.set(candidate.memberId, candidate.clubName);
  }
  const nomineesView = current
    ? current.candidates.map((candidate) => {
      const stats = nomineeStats.get(candidate.memberId) ?? null;
      return {
        memberId: candidate.memberId,
        nickname: candidate.nickname,
        code: candidate.communityCode,
        club: clubByMember.get(candidate.memberId) ?? '—',
        rating: candidate.seedRating,
        // Le nombre de matchs est celui de la saison entière : ligue, Ligue des
        // Champions et coupes réunies. `seedMatches` est la photo de l'ouverture.
        matches: stats?.matches ?? candidate.seedMatches,
        rank: candidate.seedRank,
        stats,
        honours: nomineeHonours.get(candidate.memberId) ?? null,
      };
    })
    : [];

  return (
    <>
      <PageHero
        eyebrow="La plus haute distinction"
        title="Ballon d’Or."
        description="Vingt nommés, tirés des notes de la saison. Chaque player classe ses trois favoris ; les ADM votent ensuite, avec un poids de rôle. Le lauréat combine le vote, les notes, les performances et le palmarès de l’édition."
        breadcrumbs={[{ label: 'Ballon d’Or' }]}
        actions={(
          <ShareLinks
            url={csfAbsoluteUrl('/csfmmph/ballon-dor')}
            title="CSFMMPH — Ballon d’Or"
            text="Vingt nommés, un top 3, un lauréat."
            label="Partager"
          />
        )}
        variant="archive"
      />

      {!current ? (
        <section className="csf-section">
          <Empty title="Le Ballon d’Or arrive.">
            La première édition s’ouvrira après la Ligue des Champions, quand les notes de la saison seront complètes.
          </Empty>
          {nominees.length > 0 ? (
            <>
              <SectionHead
                kicker="À suivre"
                title="Les vingt meilleures notes du moment"
                action={<TopPlayersShare />}
              />
              <LiveTopRatings
                initial={ratingRows(nominees, 20, moves.ready ? moves.moves : undefined)}
                variant="ballon"
                limit={20}
              />
              <p className="csf-note">
                Poids d’un match : 1 pour les cinq ligues, la Ligue des Champions et la Supercoupe ;
                0,5 pour les autres coupes ; 0,45 pour le Week-end Challenge ; 0,25 pour les sélections.
                Le barrage ne compte pas. Le Week-end Challenge pèse aussi 0,45 dans la performance
                Ballon d’Or, contre 1 pour les ligues et la Ligue des Champions.
                La note est réduite vers 6,0 tant que l’échantillon est petit : un player à un
                match ne devance pas une saison complète. Un titre ne modifie jamais cette note :
                il pèse dans le palmarès et dans le score final du Ballon d’Or, pas dans la moyenne
                des matchs.
              </p>
            </>
          ) : null}
        </section>
      ) : (
        <>
          <section className="csf-bd-hero" data-accent="gold">
            <div className="csf-bd-hero__main">
              <div className="csf-kicker">
                Édition {current.editionNo} · {STATUS_LABEL[current.status] ?? current.status}
              </div>
              <h2 className="csf-bd-hero__title">{current.label}</h2>
              {winner ? (
                <p className="csf-bd-hero__winner">
                  <span className="csf-bd-hero__crown" aria-hidden>★</span>
                  {winner.nickname}
                  <em>{winner.communityCode}</em>
                </p>
              ) : (
                <p className="csf-bd-hero__text">
                  {current.status === 'voting'
                    ? `Vote des players ouvert${dateLabel(current.closesAt) ? ` jusqu’au ${dateLabel(current.closesAt)}` : ''}. ${current.ballots} bulletin(s) déposé(s).`
                    : current.status === 'admin_voting'
                      ? `Le vote des players est clos. Les ADM votent${dateLabel(current.closesAt) ? ` depuis le ${dateLabel(current.closesAt)}` : ''}.`
                      : `Vote clos${dateLabel(current.closesAt) ? ` le ${dateLabel(current.closesAt)}` : ''} · ${current.ballots} bulletin(s).`}
                </p>
              )}
              {session?.isPrincipal ? (
                <Link href="/csfmmph/admin/ballon-dor" className="csf-btn csf-btn--ghost csf-btn--sm">
                  Administration du scrutin
                </Link>
              ) : null}
            </div>
            <div className="csf-bd-hero__orb" aria-hidden />
          </section>

          {votingPhase ? (
            <section className="csf-section">
              <SectionHead
                kicker={context?.phase === 'admin' ? 'Tour des ADM' : 'Votre bulletin'}
                title="Classez vos trois favoris"
              />
              {!session ? (
                <p className="csf-note">
                  <Link href={`/csfmmph/login?next=${encodeURIComponent('/csfmmph/ballon-dor')}`} className="csf-link">
                    Connectez-vous
                  </Link>{' '}
                  pour déposer votre bulletin.
                </p>
              ) : context?.phase === 'admin' && !session.isStaff ? (
                <p className="csf-note">Le tour des ADM est en cours. Le résultat sera publié à sa clôture.</p>
              ) : context?.phase === 'player' && !context.eligible ? (
                <p className="csf-note">
                  Ce scrutin est réservé aux players engagés dans un des cinq championnats principaux ou en
                  Ligue des Champions cette saison.
                </p>
              ) : (
                <>
                  {context?.ownBallot ? (
                    <p className="csf-note">Votre bulletin est enregistré : vous pouvez encore le modifier.</p>
                  ) : context?.abstained ? (
                    <p className="csf-note">Vous vous êtes abstenu pour cette édition.</p>
                  ) : null}
                  <Ballot
                    editionId={current.id}
                    candidates={nomineesView}
                    ownBallot={context?.ownBallot ?? null}
                    selfId={session.member.id}
                  />
                </>
              )}
            </section>
          ) : null}

          {!votingPhase && current.ranking.length > 0 ? (
            <section className="csf-section">
              <SectionHead
                kicker={`${current.ballots} bulletin(s)`}
                title={current.status === 'published' ? 'Dépouillement final' : 'Dépouillement'}
              />
              <ol className="csf-bd-list">
                {current.ranking.map((row, index) => (
                  <li key={row.memberId} className={`csf-bd-list__row${index === 0 ? ' is-first' : ''}`}>
                    <span className="csf-bd-list__rank">{row.place}</span>
                    <span className="csf-bd-list__id">
                      <b>{row.nickname}</b>
                      <small>
                        {row.club} · vote {row.votePoints.toFixed(1)} · note {row.rating.toFixed(2)} · perf. {row.performance.toFixed(0)} · palmarès {row.honours.toFixed(0)}
                      </small>
                    </span>
                    <span className="csf-bd-list__note">{row.score.toFixed(2)}</span>
                  </li>
                ))}
              </ol>
              <p className="csf-note">
                Score final : {FINAL_SCORE_FORMULA}. La performance note le résultat, l’attaque,
                la défense et le volume de matchs ; les ligues et la Ligue des Champions pèsent 1,
                le Week-end Challenge 0,45. Le palmarès reprend les distinctions de l’édition
                (Soulier d’Or, meilleure défense, titres).
              </p>
            </section>
          ) : null}

          <section className="csf-section">
            <SectionHead
              kicker="Nommés"
              title="Les vingt de l’édition"
              action={<TopPlayersShare />}
            />
            <ol className="csf-bd-list">
              {current.candidates.map((candidate) => (
                <li key={candidate.memberId} className="csf-bd-list__row">
                  <span className="csf-bd-list__rank">{candidate.seedRank}</span>
                  <span className="csf-bd-list__id">
                    <b>{candidate.nickname}</b>
                    <small>{candidate.communityCode} · {candidate.seedMatches} match(s)</small>
                  </span>
                  <span className="csf-bd-list__meta">{Math.round(candidate.seedCoverage * 100)} % relevés</span>
                  <span className="csf-bd-list__note">{candidate.seedRating.toFixed(2)}</span>
                </li>
              ))}
            </ol>
            <p className="csf-note">
              Nommés sur les notes cumulées de {leagues.length > 0 ? scopeLabel.toLowerCase() : 'la saison'}.
              Poids d’un match : 1 pour les cinq ligues, la Ligue des Champions et la Supercoupe ; 0,5 pour
              les autres coupes ; 0,45 pour le Week-end Challenge ; 0,25 pour les sélections. Le barrage ne compte pas.
              Points du bulletin : 5, 3 puis 1. Pondération du tour des ADM : conseil 1,40 · principal 1,70.
            </p>
          </section>
        </>
      )}

      {history.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Palmarès" title="Les éditions précédentes" />
          <div className="csf-grid">
            {history.map((edition) => (
              <article key={edition.id} className="csf-card">
                <div className="csf-kicker">Édition {edition.editionNo}</div>
                <h3 className="csf-card-title">{edition.label}</h3>
                <p className="csf-card-text">
                  {edition.winnerNickname
                    ? `Lauréat : ${edition.winnerNickname}`
                    : STATUS_LABEL[edition.status] ?? edition.status}
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
