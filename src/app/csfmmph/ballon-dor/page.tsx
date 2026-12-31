import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { Empty, SectionHead } from '@/components/csfmmph/ui';
import { Ballot } from '@/components/csfmmph/ballon-dor/Ballot';
import { BallonDorBoards } from '@/components/csfmmph/ballon-dor/BallonDorBoards';
import { TopPlayersShare } from '@/components/csfmmph/TopPlayersShare';
import { buildContenderRows, buildOfficialRows } from '@/lib/csfmmph/ballon-dor-boards';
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

export default async function BallonDorPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const initialTab = params.tab === 'notes' ? 'ratings' as const : 'board' as const;
  const [{ current, history, nominees, leagues, scopeLabel }, session, { moves, allCandidates }] = await Promise.all([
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
  const contenders = buildContenderRows(nominees, 20);
  const official = buildOfficialRows(current?.ranking ?? []);
  const scores = ratingRows(allCandidates, 20, moves.ready ? moves.moves : undefined);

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
        </>
      )}

      {nominees.length > 0 ? (
        <section className="csf-section">
          <SectionHead
            kicker="Deux lectures"
            title="Le classement et les notes"
            action={<TopPlayersShare />}
          />
          <BallonDorBoards contenders={contenders} official={official} ratings={scores} initialTab={initialTab} />
          <p className="csf-note">
            Périmètre des nommés : {leagues.length > 0 ? scopeLabel.toLowerCase() : 'la saison'}.
            Poids d’un match : 1 pour les cinq ligues, la Ligue des Champions et la Supercoupe ;
            0,5 pour les autres coupes ; 0,45 pour le Week-end Challenge ; 0,25 pour les sélections.
            La Coupe du Nouvel An pèse 0,50 dans la note et dans la performance Ballon d’Or, comme
            le Week-end Challenge (0,45). Le barrage ne compte pas. Points du bulletin : 5, 3 puis 1.
            Pondération du tour des ADM : conseil 1,40 · principal 1,70.
          </p>
        </section>
      ) : null}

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
