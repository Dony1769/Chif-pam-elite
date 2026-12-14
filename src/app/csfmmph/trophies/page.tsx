import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { CsfLogo, Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { LegacyHonourList } from '@/components/csfmmph/LegacyHonourList';
import { EMPTY_FINAL_INDEX, championshipHasFinal, isFinalAward } from '@/lib/csfmmph/finals';
import { LEGACY_HONOUR_SELECT_WITH_MEMBER, countLegacyTitles, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import { csfPublicClient } from '@/server/csfmmph/client';
import { loadFinalIndex } from '@/server/csfmmph/finals';

export const metadata: Metadata = { title: 'Palmarès' };

type Award = {
  id: string;
  season_id: string | null;
  awarded_at: string;
  csf_trophies: { name?: string | null; category?: string | null; description?: string | null } | null;
  csf_seasons: { label?: string | null; csf_championships?: { name?: string | null; slug?: string | null } | null } | null;
  csf_members: { nickname?: string | null; community_code?: string | null; avatar_path?: string | null } | null;
};

const CATEGORY_LABEL: Record<string, string> = {
  title: 'Titre',
  runner_up: 'Finaliste',
  award: 'Distinction',
  individual: 'Distinction individuelle',
};

function categoryLabel(category: string | null | undefined) {
  if (!category) return 'Distinction';
  return CATEGORY_LABEL[category] ?? category;
}

export default async function TrophiesPage() {
  const db = csfPublicClient();
  const [{ data: awards }, { data: honours }] = await Promise.all([
    db
      ? db
        .from('csf_trophy_awards')
        .select(
          'id, season_id, awarded_at, csf_trophies(name, category, description), csf_seasons(label, csf_championships(name, slug)), csf_members!csf_trophy_awards_member_id_fkey(nickname, community_code, avatar_path)',
        )
        .order('awarded_at', { ascending: false })
        .limit(120)
      : Promise.resolve({ data: [] as unknown[] }),
    db
      ? db
        .from('csf_legacy_honours')
        .select(LEGACY_HONOUR_SELECT_WITH_MEMBER)
        .order('created_at', { ascending: false })
        .limit(60)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  const rows = (awards ?? []) as unknown as Award[];
  const legacyRows = (honours ?? []) as unknown as LegacyHonour[];
  const showSeasonGallery = rows.length > 0 || legacyRows.length === 0;
  const finalIndex = db
    ? await loadFinalIndex(db, {
        seasonIds: rows.map((row) => row.season_id),
        championshipIds: legacyRows.map((row) => row.championship_id),
      })
    : EMPTY_FINAL_INDEX;

  const titles = rows.filter((row) => row.csf_trophies?.category === 'title');
  const finalists = rows.filter((row) => isFinalAward(row, finalIndex));
  const lostFinals =
    finalists.length +
    legacyRows
      .filter((row) => row.trophy?.category === 'runner_up' && championshipHasFinal(row.championship_id, row.championship?.kind, finalIndex))
      .reduce((total, row) => total + Number(row.titles_count ?? 1), 0);
  const legacyTitles = countLegacyTitles(legacyRows);
  const decorated = new Set<string>([
    ...rows.map((row) => row.csf_members?.community_code).filter((code): code is string => Boolean(code)),
    ...legacyRows.map((row) => row.member_id),
  ]);
  const championships = new Set<string>([
    ...rows.map((row) => row.csf_seasons?.csf_championships?.slug).filter((slug): slug is string => Boolean(slug)),
    ...legacyRows.map((row) => row.championship?.slug ?? row.championship_id),
  ]);

  const laureats = new Map<string, { name: string; code: string | null; titles: number; finals: number }>();
  const tally = (
    key: string,
    name: string | null | undefined,
    code: string | null | undefined,
    category: string | null | undefined,
    count = 1,
    isFinal = false,
  ) => {
    if (category !== 'title' && category !== 'runner_up') return;
    const entry = laureats.get(key) ?? { name: name ?? 'Player', code: code ?? null, titles: 0, finals: 0 };
    if (category === 'title') entry.titles += count;
    if (isFinal) entry.finals += count;
    laureats.set(key, entry);
  };
  for (const row of rows) {
    tally(
      row.csf_members?.community_code ?? row.id,
      row.csf_members?.nickname,
      row.csf_members?.community_code,
      row.csf_trophies?.category,
      1,
      isFinalAward(row, finalIndex),
    );
  }
  for (const row of legacyRows) {
    tally(
      row.member_id,
      row.member?.nickname,
      row.member?.community_code,
      row.trophy?.category,
      Number(row.titles_count ?? 1),
      championshipHasFinal(row.championship_id, row.championship?.kind, finalIndex),
    );
  }
  const podium = [...laureats.values()]
    .sort((a, b) => b.titles - a.titles || b.finals - a.finals)
    .slice(0, 3);

  const boards = new Map<string, { name: string; slug: string | null; awards: Award[] }>();
  for (const row of rows) {
    const championship = row.csf_seasons?.csf_championships;
    const key = championship?.slug ?? 'sans-championnat';
    const board = boards.get(key) ?? {
      name: championship?.name ?? 'Distinctions générales',
      slug: championship?.slug ?? null,
      awards: [],
    };
    board.awards.push(row);
    boards.set(key, board);
  }
  const orderedBoards = [...boards.values()].sort((a, b) => b.awards.length - a.awards.length);

  return (
    <>
      <PageHero
        eyebrow="Distinctions"
        title="Le palmarès de la communauté."
        description="Les distinctions de saison sont attribuées à la clôture officielle ; les titres antérieurs à la plateforme complètent le palmarès."
        breadcrumbs={[{ label: 'Palmarès' }]}
        actions={<Link href="/csfmmph/hall-of-fame" className="csf-btn csf-btn--ghost">Hall of Fame</Link>}
        variant="archive"
      />

      <section className="csf-palmares-stats" data-reveal="up">
        <div className="csf-palmares-stat">
          <b className="csf-palmares-stat__value" data-count>{rows.length + legacyRows.length}</b>
          <span className="csf-palmares-stat__label">Distinctions</span>
        </div>
        <div className="csf-palmares-stat">
          <b className="csf-palmares-stat__value" data-count>{titles.length + legacyTitles}</b>
          <span className="csf-palmares-stat__label">Titres</span>
        </div>
        <div className="csf-palmares-stat">
          <b className="csf-palmares-stat__value" data-count>{decorated.size}</b>
          <span className="csf-palmares-stat__label">Players décorés</span>
        </div>
        <div className="csf-palmares-stat">
          <b className="csf-palmares-stat__value" data-count>{championships.size}</b>
          <span className="csf-palmares-stat__label">Championnats</span>
        </div>
      </section>

      {podium.length > 0 ? (
        <section className="csf-section" data-csf-tour="trophies-podium">
          <SectionHead kicker="Légendes" title="Les plus décorés" />
          <div className="csf-laureats">
            {podium.map((laureat, index) => (
              <article key={laureat.code ?? laureat.name} className="csf-laureat" data-rank={index + 1} data-reveal="up">
                <span className="csf-laureat__rank" aria-hidden>{String(index + 1).padStart(2, '0')}</span>
                <div className="csf-laureat__who">
                  <CsfLogo path={null} name={laureat.name} bucket={CSF_BUCKETS.avatars} size="md" />
                  <div>
                    <h3 className="csf-laureat__name">
                      {laureat.code ? (
                        <Link href={`/csfmmph/players/${laureat.code}`}>{laureat.name}</Link>
                      ) : (
                        laureat.name
                      )}
                    </h3>
                    <span className="csf-laureat__code">{laureat.code ?? '—'}</span>
                  </div>
                </div>
                <dl className="csf-laureat__figures">
                  <div><dt>Titres</dt><dd>{laureat.titles}</dd></div>
                  <div><dt>Finales</dt><dd>{laureat.finals}</dd></div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {showSeasonGallery ? (
        <section className="csf-section" data-csf-tour="trophies-gallery">
          <SectionHead kicker="Vitrine" title="Les derniers titres" />
          {titles.length === 0 ? (
            <Empty title="La vitrine attend ses premiers trophées.">
              Les distinctions apparaîtront après la clôture des premières saisons.
            </Empty>
          ) : (
            <div className="csf-vitrine-grid">
              {titles.slice(0, 6).map((award, index) => {
                const member = award.csf_members;
                const championship = award.csf_seasons?.csf_championships;
                return (
                  <article
                    key={award.id}
                    className="csf-vitrine"
                    data-reveal="up"
                    style={{ ['--reveal-delay' as string]: `${index * 70}ms` }}
                  >
                    <span className="csf-vitrine__glow" aria-hidden />
                    <header className="csf-vitrine__top">
                      <span className="csf-vitrine__seal" aria-hidden>
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
                          <path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
                        </svg>
                      </span>
                      <span className="csf-vitrine__cat">{categoryLabel(award.csf_trophies?.category)}</span>
                    </header>
                    <div className="csf-vitrine__who">
                      <CsfLogo
                        path={member?.avatar_path ?? null}
                        name={member?.nickname ?? 'Player'}
                        bucket={CSF_BUCKETS.avatars}
                        size="md"
                      />
                      <div>
                        <h3 className="csf-vitrine__name">
                          {member?.community_code ? (
                            <Link href={`/csfmmph/players/${member.community_code}`}>{member.nickname ?? 'Player'}</Link>
                          ) : (
                            member?.nickname ?? 'Player'
                          )}
                        </h3>
                        <span className="csf-vitrine__code">{member?.community_code ?? ''}</span>
                      </div>
                    </div>
                    <p className="csf-vitrine__trophy">{award.csf_trophies?.name ?? 'Trophée'}</p>
                    <footer className="csf-vitrine__meta">
                      <span>{championship?.name ?? 'CSFMMPH'}</span>
                      <span>{award.csf_seasons?.label ? `Saison ${award.csf_seasons.label}` : formatDate(award.awarded_at)}</span>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}

          {lostFinals > 0 ? (
            <p className="csf-palmares-note">
              {lostFinals} finale{lostFinals > 1 ? 's' : ''} perdue{lostFinals > 1 ? 's' : ''} figurent aussi au palmarès des players.
            </p>
          ) : null}
        </section>
      ) : null}

      {orderedBoards.length > 0 ? (
        <section className="csf-section" data-csf-tour="trophies-boards">
          <SectionHead kicker="Par compétition" title="Le registre des distinctions" />
          <div className="csf-board-grid">
            {orderedBoards.map((board, index) => (
              <article key={board.slug ?? 'general'} className="csf-board" data-reveal="up">
                <header className="csf-board__head">
                  <span className="csf-board__index">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <h3 className="csf-board__title">
                      {board.slug ? (
                        <Link href={`/csfmmph/championships/${board.slug}`}>{board.name}</Link>
                      ) : (
                        board.name
                      )}
                    </h3>
                    <span className="csf-board__count">
                      {board.awards.length} distinction{board.awards.length > 1 ? 's' : ''}
                    </span>
                  </div>
                </header>
                <ul className="csf-board__list">
                  {board.awards.slice(0, 6).map((award) => {
                    const member = award.csf_members;
                    return (
                      <li key={award.id} className="csf-board__row">
                        <span className="csf-board__season">{award.csf_seasons?.label ?? '—'}</span>
                        {member?.community_code ? (
                          <Link className="csf-board__who" href={`/csfmmph/players/${member.community_code}`}>
                            {member.nickname ?? 'Player'}
                          </Link>
                        ) : (
                          <span className="csf-board__who">{member?.nickname ?? 'Player'}</span>
                        )}
                        <span className="csf-board__trophy">{award.csf_trophies?.name ?? 'Trophée'}</span>
                      </li>
                    );
                  })}
                </ul>
                {board.awards.length > 6 ? (
                  <span className="csf-board__more">
                    +{board.awards.length - 6} autre{board.awards.length - 6 > 1 ? 's' : ''}
                  </span>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {legacyRows.length > 0 ? (
        <section className="csf-section" data-csf-tour="legacy-trophies">
          <SectionHead kicker="Avant la plateforme" title="Titres historiques" />
          <p className="csf-small csf-muted" style={{ marginTop: 0 }}>
            Obtenus avant l’ouverture de la plateforme, vérifiés et saisis par la direction.
          </p>
          <LegacyHonourList rows={legacyRows} showMember />
        </section>
      ) : null}
    </>
  );
}
