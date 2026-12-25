import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { CsfLogo, SectionHead } from '@/components/csfmmph/ui';
import { TrophyGlyph } from '@/components/csfmmph/TrophyGlyph';
import { PalmaresRegistry } from '@/components/csfmmph/PalmaresRegistry';
import { EMPTY_FINAL_INDEX, championshipHasFinal, isFinalAward } from '@/lib/csfmmph/finals';
import { LEGACY_HONOUR_SELECT_WITH_MEMBER, countLegacyTitles, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';
import { buildRegistry, type RegistryAward } from '@/lib/csfmmph/palmares-registry';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import { csfPublicClient } from '@/server/csfmmph/client';
import { loadFinalIndex } from '@/server/csfmmph/finals';

export const metadata: Metadata = { title: 'Palmarès' };

type Award = {
  id: string;
  season_id: string | null;
  member_id: string;
  awarded_at: string;
  csf_trophies: { code?: string | null; name?: string | null; category?: string | null; description?: string | null } | null;
  csf_seasons: {
    label?: string | null;
    csf_championships?: { name?: string | null; slug?: string | null; kind?: string | null } | null;
  } | null;
  csf_members: { nickname?: string | null; community_code?: string | null; avatar_path?: string | null } | null;
  /** Distinction CSFMMPH de l'édition (Soulier d'Or, meilleure défense). */
  edition?: boolean;
};

type EditionAward = {
  id: string;
  edition_no: string;
  member_id: string;
  value: number | null;
  details: Record<string, unknown> | null;
  created_at: string;
  csf_trophies: Award['csf_trophies'];
  csf_members: Award['csf_members'];
};

export default async function TrophiesPage() {
  const db = csfPublicClient();
  const [{ data: awards }, { data: honours }, { data: editionAwards }] = await Promise.all([
    db
      ? db
        .from('csf_trophy_awards')
        .select(
          'id, season_id, member_id, awarded_at, csf_trophies(code, name, category, description), csf_seasons(label, csf_championships(name, slug, kind)), csf_members!csf_trophy_awards_member_id_fkey(nickname, community_code, avatar_path)',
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
    db
      ? db
        .from('csf_edition_awards')
        .select(
          'id, edition_no, member_id, value, details, created_at, csf_trophies(code, name, category, description), csf_members!csf_edition_awards_member_id_fkey(nickname, community_code, avatar_path)',
        )
        .order('created_at', { ascending: false })
        .limit(120)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  const rows = (awards ?? []) as unknown as Award[];
  const legacyRows = (honours ?? []) as unknown as LegacyHonour[];
  // Les distinctions CSFMMPH de l'édition se lisent comme une compétition à
  // part : une seule armoire « CSFMMPH » dans le palmarès.
  const editionRows: Award[] = ((editionAwards ?? []) as unknown as EditionAward[]).map((row) => ({
    id: row.id,
    season_id: null,
    member_id: row.member_id,
    awarded_at: row.created_at,
    csf_trophies: row.csf_trophies,
    csf_seasons: {
      label: row.edition_no,
      csf_championships: { name: 'CSFMMPH', slug: null, kind: 'global' },
    },
    csf_members: row.csf_members,
    edition: true,
  }));
  const allRows = [...rows, ...editionRows];
  const finalIndex = db
    ? await loadFinalIndex(db, {
        seasonIds: allRows.map((row) => row.season_id),
        championshipIds: legacyRows.map((row) => row.championship_id),
      })
    : EMPTY_FINAL_INDEX;

  const titles = allRows.filter((row) => row.csf_trophies?.category === 'title');
  const finalists = allRows.filter((row) => isFinalAward(row, finalIndex));
  const lostFinals =
    finalists.length +
    legacyRows
      .filter((row) => row.trophy?.category === 'runner_up' && championshipHasFinal(row.championship_id, row.championship?.kind, finalIndex))
      .reduce((total, row) => total + Number(row.titles_count ?? 1), 0);
  const legacyTitles = countLegacyTitles(legacyRows);
  const decorated = new Set<string>([
    ...allRows.map((row) => row.csf_members?.community_code).filter((code): code is string => Boolean(code)),
    ...legacyRows.map((row) => row.member_id),
  ]);
  const championships = new Set<string>([
    ...allRows.map((row) => row.csf_seasons?.csf_championships?.slug).filter((slug): slug is string => Boolean(slug)),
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
  for (const row of allRows) {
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

  const registry = buildRegistry(
    legacyRows,
    allRows.map(
      (row): RegistryAward => ({
        id: row.id,
        awarded_at: row.awarded_at ?? null,
        trophy: row.csf_trophies
          ? {
              code: row.csf_trophies.code ?? null,
              name: row.csf_trophies.name ?? null,
              category: row.csf_trophies.category ?? null,
            }
          : null,
        season: row.csf_seasons ? { label: row.csf_seasons.label ?? null } : null,
        championship: row.csf_seasons?.csf_championships
          ? {
              name: row.csf_seasons.csf_championships.name ?? null,
              slug: row.csf_seasons.csf_championships.slug ?? null,
              kind: row.csf_seasons.csf_championships.kind ?? null,
            }
          : null,
        member_id: row.member_id,
        member: row.csf_members
          ? {
              nickname: row.csf_members.nickname ?? null,
              community_code: row.csf_members.community_code ?? null,
              avatar_path: row.csf_members.avatar_path ?? null,
            }
          : null,
      }),
    ),
  );

  const boards = new Map<string, { name: string; slug: string | null; awards: Award[] }>();
  for (const row of allRows) {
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
        description="Les distinctions de saison sont attribuées à la clôture officielle ; le Soulier d’Or et la meilleure défense CSFMMPH couronnent l’ensemble des compétitions d’une édition. Les titres antérieurs à la plateforme complètent le palmarès."
        breadcrumbs={[{ label: 'Palmarès' }]}
        actions={<Link href="/csfmmph/hall-of-fame" className="csf-btn csf-btn--ghost">Hall of Fame</Link>}
        variant="archive"
      />

      <section className="csf-palmares-stats" data-reveal="up">
        <div className="csf-palmares-stat">
          <b className="csf-palmares-stat__value" data-count>{allRows.length + legacyRows.length}</b>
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
              <article
                key={laureat.code ?? laureat.name}
                className="csf-laureat"
                data-rank={index + 1}
                data-reveal="up"
                data-sfx="trophy"
              >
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

      <section className="csf-section" data-csf-tour="trophies-registry">
        <SectionHead kicker="Registre" title="Tout le palmarès, player par player" />
        <PalmaresRegistry players={registry} />
        {lostFinals > 0 ? (
          <p className="csf-palmares-note">
            {lostFinals} finale{lostFinals > 1 ? 's' : ''} perdue{lostFinals > 1 ? 's' : ''} figurent aussi au palmarès des players.
          </p>
        ) : null}
      </section>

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
                          <span className="csf-board__trophy">
                            <TrophyGlyph
                              code={award.csf_trophies?.code}
                              name={award.csf_trophies?.name}
                              category={award.csf_trophies?.category}
                              size={14}
                            />
                            {award.csf_trophies?.name ?? 'Trophée'}
                          </span>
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

    </>
  );
}
