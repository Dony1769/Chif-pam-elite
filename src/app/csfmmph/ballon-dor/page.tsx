import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { Empty, SectionHead } from '@/components/csfmmph/ui';
import { Ballot } from '@/components/csfmmph/ballon-dor/Ballot';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { formatRating } from '@/lib/csfmmph/ratings';
import { loadBallonDorPage } from '@/server/csfmmph/ballon-dor';
import { csfServerClient } from '@/server/csfmmph/client';
import { getCsfSession } from '@/server/csfmmph/session';

export const metadata: Metadata = {
  title: 'Ballon d’Or',
  description: 'Le Ballon d’Or CSFMMPH : dix nommés, un vote de la communauté, un lauréat par saison.',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'En préparation',
  voting: 'Vote ouvert',
  closed: 'Vote clos',
  published: 'Publié',
};

function dateLabel(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));
}

async function loadOwnBallot(editionId: string): Promise<string[] | null> {
  const session = await getCsfSession();
  if (!session) return null;
  const supabase = await csfServerClient();
  const { data } = await supabase
    .from('csf_ballon_dor_votes')
    .select('candidate_member_id, rank')
    .eq('edition_id', editionId)
    .eq('voter_member_id', session.userId)
    .order('rank');
  const rows = (data ?? []) as Array<{ candidate_member_id: string }>;
  return rows.length === 10 ? rows.map((row) => row.candidate_member_id) : null;
}

export default async function BallonDorPage() {
  const [{ current, history, nominees, leagues }, session] = await Promise.all([
    loadBallonDorPage(),
    getCsfSession(),
  ]);

  const ownBallot = current && current.status === 'voting' && session
    ? await loadOwnBallot(current.id)
    : null;

  const winner = current?.status === 'published'
    ? current.candidates.find((candidate) => candidate.memberId === current.winnerMemberId)
    : null;

  return (
    <>
      <PageHero
        eyebrow="La plus haute distinction"
        title="Ballon d’Or."
        description="Dix nommés, tirés des notes de la saison. La communauté classe les dix joueurs ; le vote d’un ADM pèse un peu plus qu’un vote de player, celui d’un ADM principal davantage encore."
        breadcrumbs={[{ label: 'Ballon d’Or' }]}
        actions={(
          <ShareLinks
            url={csfAbsoluteUrl('/csfmmph/ballon-dor')}
            title="CSFMMPH — Ballon d’Or"
            text="Dix nommés, un vote, un lauréat."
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
              <SectionHead kicker="À suivre" title="Les dix meilleures notes du moment" />
              <ol className="csf-bd-list">
                {nominees.map((candidate, index) => (
                  <li key={candidate.participationId} className="csf-bd-list__row">
                    <span className="csf-bd-list__rank">{index + 1}</span>
                    <span className="csf-bd-list__id">
                      <b>{candidate.name}</b>
                      <small>{candidate.clubName ?? 'Sans club'} · {candidate.summary.matches} match(s)</small>
                    </span>
                    <span className="csf-bd-list__note">{formatRating(candidate.summary.average)}</span>
                  </li>
                ))}
              </ol>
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
              {current.status === 'published' && winner ? (
                <p className="csf-bd-hero__winner">
                  <span className="csf-bd-hero__crown" aria-hidden>★</span>
                  {winner.nickname}
                  <em>{winner.communityCode}</em>
                </p>
              ) : (
                <p className="csf-bd-hero__text">
                  {current.status === 'voting'
                    ? `Vote ouvert${dateLabel(current.closesAt) ? ` jusqu’au ${dateLabel(current.closesAt)}` : ''}. ${current.ballots} bulletin(s) déposé(s).`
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

          {current.status === 'voting' ? (
            <section className="csf-section">
              <SectionHead kicker="Votre bulletin" title="Classez les dix nommés" />
              {session ? (
                <Ballot editionId={current.id} candidates={current.candidates} ownBallot={ownBallot} />
              ) : (
                <p className="csf-note">
                  <Link href={`/csfmmph/login?next=${encodeURIComponent('/csfmmph/ballon-dor')}`} className="csf-link">
                    Connectez-vous
                  </Link>{' '}
                  pour déposer votre bulletin.
                </p>
              )}
            </section>
          ) : null}

          {current.status !== 'voting' && current.tally.length > 0 ? (
            <section className="csf-section">
              <SectionHead
                kicker={`${current.ballots} bulletin(s)`}
                title={current.status === 'published' ? 'Dépouillement final' : 'Dépouillement'}
              />
              <ol className="csf-bd-list">
                {current.tally.map((row, index) => (
                  <li key={row.memberId} className={`csf-bd-list__row${index === 0 ? ' is-first' : ''}`}>
                    <span className="csf-bd-list__rank">{index + 1}</span>
                    <span className="csf-bd-list__id">
                      <b>{row.nickname}</b>
                      <small>
                        {row.firsts} première(s) place(s) · players {row.playerPoints} · ADM {row.adminPoints} · principaux {row.principalPoints}
                      </small>
                    </span>
                    <span className="csf-bd-list__note">{row.points.toFixed(2)}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section className="csf-section">
            <SectionHead kicker="Nommés" title="Les dix de l’édition" />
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
            <p className="csf-ch-note csf-ch-note--muted">
              Nommés sur les notes cumulées de {leagues.length > 0 ? leagues.join(', ') : 'la saison'}.
              Pondérations du vote : player 1,00 · ADM 1,40 · ADM principal 1,70.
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
