import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';
import { CsfLogo, Empty, SectionHead, StatusBadge } from '@/components/csfmmph/ui';
import { CompetitionDeck, type CompetitionDeckItem } from '@/components/csfmmph/premium/CompetitionDeck';
import { MatchScoreCard, Podium } from '@/components/csfmmph/premium/cards';
import { championshipStatusLabel, displayChampionshipStatus } from '@/lib/csfmmph/championship-status';
import { competitionAccent, competitionShortLabel } from '@/lib/csfmmph/identity';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { listChampionships, listAnnouncements, listSeasons } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import {
  getPlatformStats,
  listLatestChampions,
  listRecentResults,
  listRecordHolders,
  listUpcomingMatches,
} from '@/server/csfmmph/home';

export const metadata: Metadata = {
  title: { absolute: 'CSFMMPH — Communauté Sakalakawèl de FC Mobile, Haïti' },
  description:
    'CSFMMPH (Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti) : championnats permanents, classements vérifiés, trophées, records et archives du football compétitif FC Mobile.',
  alternates: { canonical: '/csfmmph' },
};

const MARQUEE = [
  'Mémoire',
  'Prestige',
  'Transparence',
  'Communauté',
  'Chaque saison laisse une trace',
  'Chaque player a une histoire',
];

export default async function CsfHomePage() {
  const session = await getCsfSession();
  const [stats, championships, seasons, upcoming, results, champions, records, news] = await Promise.all([
    getPlatformStats(),
    listChampionships(),
    listSeasons(),
    listUpcomingMatches(5),
    listRecentResults(5),
    listLatestChampions(4),
    listRecordHolders(4),
    listAnnouncements(3),
  ]);

  const active = championships.filter((championship) => {
    const status = displayChampionshipStatus(championship, seasons);
    return status === 'running' || status === 'registration' || status === 'scheduled' || status === 'ready_to_close';
  });
  const highlighted = (active.length > 0 ? active : championships).slice(0, 6);

  const seasonsByChampionship = new Map<string, typeof seasons>();
  for (const season of seasons) {
    const list = seasonsByChampionship.get(season.championship_id) ?? [];
    list.push(season);
    seasonsByChampionship.set(season.championship_id, list);
  }

  const deckItems: CompetitionDeckItem[] = highlighted.map((championship) => {
    const owned = seasonsByChampionship.get(championship.id) ?? [];
    const fieldSize = owned.reduce((max, season) => Math.max(max, season.participant_count ?? 0), 0);
    const status = displayChampionshipStatus(championship, seasons);
    return {
      id: championship.id,
      href: `/csfmmph/championships/${championship.slug}`,
      name: championship.name,
      shortName: competitionShortLabel(championship.name, championship.short_name),
      description: championship.description,
      logo: csfPublicUrl(CSF_BUCKETS.championshipLogos, championship.logo_path),
      accent: competitionAccent(championship),
      status,
      statusLabel: championshipStatusLabel(status),
      seasonCount: owned.length,
      participantCount: fieldSize,
    };
  });

  return (
    <>
      <section className="csf-cinema" data-spotlight data-csf-tour="home-hero">
        <div className="csf-cinema__seal" aria-hidden data-breathe>
          <CsfEmblem size={320} />
        </div>
        <div className="csf-cinema__inner">
          <div className="csf-cinema__grid">
            <div>
              <div className="csf-eyebrow" data-decode>
                <span className="csf-eyebrow__line" aria-hidden />
                Fondée pour durer · Haïti
              </div>
              <h1 className="csf-cinema__title" data-mask>CSF<span>MMPH</span></h1>
              <p className="csf-cinema__tagline">
                Every player has a story.<br />
                <em>Every championship makes history.</em>
              </p>
              <p className="csf-cinema__lead">
                La fédération numérique du football compétitif FC Mobile en Haïti. Des championnats
                permanents, des résultats vérifiés, des trophées, et la mémoire de chaque player.
              </p>
              <div className="csf-actions" style={{ marginTop: 24 }}>
                <Link href="/csfmmph/championships" className="csf-btn csf-btn--gold">Découvrir les championnats</Link>
                <Link href={session ? '/csfmmph/dashboard' : '/csfmmph/register'} className="csf-btn csf-btn--ghost">{session ? 'Mon espace' : 'Créer mon profil de player'}</Link>
              </div>
            </div>

            <aside className="csf-spotlight" data-parallax="soft">
              <div className="csf-spotlight__seal" aria-hidden>
                <CsfEmblem size={86} />
              </div>
              <div className="csf-spotlight__eyebrow">Saison fondatrice</div>
              <p className="csf-spotlight__title">Le premier titre n’a pas encore de nom.</p>
              <p className="csf-spotlight__text">
                Chaque match validé, chaque trophée et chaque saison sera conservé ici. Le livre est
                ouvert.
              </p>
              <div className="csf-spotlight__line" aria-hidden />
              <div className="csf-spotlight__facts">
                <div><b data-count data-count-to={stats.members}>{stats.members}</b><span>players inscrits</span></div>
                <div><b data-count data-count-to={stats.championships}>{stats.championships}</b><span>championnats</span></div>
              </div>
              <Link href="/csfmmph/championships" className="csf-spotlight__cta">
                Ouvrir le livre d’histoire <span aria-hidden>→</span>
              </Link>
            </aside>
          </div>
        </div>

        <div className="csf-cinema__kpis">
          <div className="csf-kpi"><b className="csf-kpi__value" data-count data-count-to={stats.members}>{stats.members}</b><span className="csf-kpi__label">Players inscrits</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count data-count-to={stats.championships}>{stats.championships}</b><span className="csf-kpi__label">Championnats</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count data-count-to={stats.matches}>{stats.matches}</b><span className="csf-kpi__label">Matchs validés</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value" data-count data-count-to={stats.seasons}>{stats.seasons}</b><span className="csf-kpi__label">Saisons archivées</span></div>
        </div>
      </section>

      <div className="csf-marquee" aria-hidden="true" data-reveal="fade">
        <div className="csf-marquee__track">
          {[0, 1].map((copy) => (
            <span key={copy} className="csf-marquee__group">
              {MARQUEE.map((item) => (
                <span key={`${copy}-${item}`} className="csf-marquee__item">
                  {item}
                  <span className="csf-marquee__dot" />
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      <section className="csf-section">
        <SectionHead
          kicker="L’institution"
          title="Trois piliers. Une seule mémoire."
          action={<Link href="/csfmmph/hall-of-fame" className="csf-text-link">Entrer dans l’histoire <span aria-hidden>→</span></Link>}
        />
        <div className="csf-pillar-grid">
          <Link href="/csfmmph/championships" className="csf-pillar">
            <span className="csf-pillar__index">01</span>
            <div className="csf-pillar__body">
              <h3>Compétitions</h3>
              <p>Des championnats permanents, des formats vérifiés et des calendriers générés pour durer.</p>
              <span className="csf-pillar__cta">Explorer les compétitions <span aria-hidden>→</span></span>
            </div>
          </Link>
          <Link href="/csfmmph/players" className="csf-pillar">
            <span className="csf-pillar__index">02</span>
            <div className="csf-pillar__body">
              <h3>Players</h3>
              <p>Une identité permanente, un palmarès personnel et une carrière qui se raconte saison après saison.</p>
              <span className="csf-pillar__cta">Découvrir les players <span aria-hidden>→</span></span>
            </div>
          </Link>
          <Link href="/csfmmph/records" className="csf-pillar">
            <span className="csf-pillar__index">03</span>
            <div className="csf-pillar__body">
              <h3>Mémoire</h3>
              <p>Champions, records, trophées et archives : rien ne s’efface, tout devient patrimoine.</p>
              <span className="csf-pillar__cta">Ouvrir le livre des records <span aria-hidden>→</span></span>
            </div>
          </Link>
        </div>
      </section>

      <section className="csf-section" id="championnats" data-csf-tour="home-championships">
        <SectionHead
          kicker="Compétitions"
          title="Championnats actifs"
          action={<Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost csf-btn--sm">Tous les championnats</Link>}
        />
        {highlighted.length === 0 ? (
          <Empty
            title="Le premier championnat s’écrit bientôt."
            action={<Link href={session ? '/csfmmph/competitions' : '/csfmmph/register'} className="csf-btn csf-btn--gold csf-btn--sm">{session ? 'Voir les inscriptions' : 'Créer mon profil'}</Link>}
          >
            Les championnats officiels seront publiés par la direction de la CSFMMPH. Votre profil
            de player peut déjà être créé.
          </Empty>
        ) : (
          <CompetitionDeck items={deckItems} />
        )}
      </section>

      <div className="csf-grid csf-grid--2">
        <section className="csf-section">
          <SectionHead kicker="Calendrier" title="Prochains matchs" />
          {upcoming.length === 0 ? (
            <Empty
              title="Le calendrier attend son premier coup d’envoi."
              action={<Link href="/csfmmph/championships" className="csf-text-link">Voir les championnats <span aria-hidden>→</span></Link>}
            >
              Les prochaines affiches seront publiées dès l’ouverture des compétitions.
            </Empty>
          ) : (
            <div className="csf-section">
              {upcoming.map((match) => <MatchScoreCard key={match.id} match={match} />)}
            </div>
          )}
        </section>

        <section className="csf-section">
          <SectionHead kicker="Résultats" title="Derniers résultats validés" />
          {results.length === 0 ? (
            <Empty title="Aucun résultat validé pour l’instant.">
              Les résultats apparaîtront ici après validation par les ADM de championnat.
            </Empty>
          ) : (
            <div className="csf-section">
              {results.map((match) => <MatchScoreCard key={match.id} match={match} />)}
            </div>
          )}
        </section>
      </div>

      <section className="csf-section" id="heritage" data-csf-tour="home-heritage">
        <SectionHead
          kicker="Héritage"
          title="Derniers champions"
          action={<Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost csf-btn--sm">Explorer l’histoire</Link>}
        />
        {champions.length === 0 ? (
          <Empty
            title="Le premier nom reste à écrire."
            action={<Link href="/csfmmph/championships" className="csf-btn csf-btn--gold csf-btn--sm">Ouvrir les archives</Link>}
          >
            Les premiers champions seront inscrits à la clôture officielle de chaque saison.
          </Empty>
        ) : (
          <>
            {champions.length >= 3 ? (
              <Podium
                entries={champions.slice(0, 3).map(({ season, member, logo }, index) => ({
                  position: index + 1,
                  name: member?.nickname ?? 'Champion',
                  detail: `Saison ${season.label}`,
                  href: `/csfmmph/seasons/${season.id}`,
                  logo,
                }))}
              />
            ) : null}
          <div className="csf-grid">
            {champions.map(({ season, member, logo, championshipName }) => (
              <Link key={season.id} href={`/csfmmph/seasons/${season.id}`} className="csf-card csf-card--gold csf-card--link">
                <div className="csf-crown">Champion · {championshipName}</div>
                <div className="csf-hero-champion">
                  <CsfLogo path={logo} name={member?.nickname ?? 'Champion'} size="lg" />
                  <div>
                    <div className="csf-h3">{member?.nickname ?? 'Champion'}</div>
                    <div className="csf-small csf-muted">Saison {season.label}</div>
                  </div>
                </div>
                <div className="csf-card-foot">
                  <span className="csf-small csf-muted">{season.participant_count} participants · {season.match_count} matchs</span>
                  <span className="csf-card__arrow">Palmarès <span aria-hidden>→</span></span>
                </div>
              </Link>
            ))}
          </div>
          </>
        )}
      </section>

      <div className="csf-grid csf-grid--2">
        <section className="csf-section">
          <SectionHead
            kicker="Livre des records"
            title="Players remarquables"
            action={<Link href="/csfmmph/records" className="csf-btn csf-btn--ghost csf-btn--sm">Tous les records</Link>}
          />
          {records.length === 0 ? (
            <Empty
              title="Le livre des records est ouvert."
              action={<Link href="/csfmmph/records" className="csf-text-link">Voir le livre <span aria-hidden>→</span></Link>}
            >
              Les records seront calculés à partir des résultats validés.
            </Empty>
          ) : (
            <div className="csf-section">
              {records.map(({ record, member }) => (
                <div key={record.id} className="csf-card">
                  <div className="csf-spread">
                    <div className="csf-team">
                      <CsfLogo
                        path={member?.avatar_path ?? null}
                        name={member?.nickname ?? 'Player'}
                        bucket={CSF_BUCKETS.avatars}
                        size="sm"
                      />
                      <div>
                        <div className="csf-card-title">{member?.nickname ?? '—'}</div>
                        <div className="csf-small csf-muted">{record.label}</div>
                      </div>
                    </div>
                    <div className="csf-stat" style={{ padding: '10px 12px' }}>
                      <b>{Number(record.value)}</b>
                      <span>{record.unit ?? ''}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="csf-section">
          <SectionHead
            kicker="Actualités"
            title="Communiqués officiels"
            action={<Link href="/csfmmph/news" className="csf-btn csf-btn--ghost csf-btn--sm">Toutes les actualités</Link>}
          />
          {news.length === 0 ? (
            <Empty title="La direction prépare ses premiers communiqués.">
              Les annonces officielles, calendriers et décisions seront publiés ici.
            </Empty>
          ) : (
            <div className="csf-section">
              {news.map((item) => (
                <Link key={item.id} href={`/csfmmph/news/${item.slug}`} className="csf-card csf-card--link">
                  <div className="csf-card-head">
                    <h3 className="csf-card-title">{item.title}</h3>
                    <StatusBadge status={item.category} />
                  </div>
                  <p className="csf-card-text">{item.excerpt || 'Communiqué de la direction.'}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="csf-manifesto">
        <span className="csf-manifesto__quote" aria-hidden>“</span>
        <blockquote>
          Ici, aucun résultat ne s’efface. Chaque saison devient une archive.<br />
          <em>Chaque player laisse une trace.</em>
        </blockquote>
        <div className="csf-manifesto__sign">— La direction CSFMMPH</div>
      </section>

      <section className="csf-section">
        <SectionHead kicker="Le parcours" title="Comment entrer dans l’histoire" />
        <ol className="csf-steps">
          <li className="csf-step">
            <span className="csf-step__num">01</span>
            <h3>Créer son profil</h3>
            <p>Un pseudonyme unique, une identité permanente et un identifiant communautaire.</p>
            <Link href={session ? '/csfmmph/dashboard' : '/csfmmph/register'} className="csf-text-link">{session ? 'Ouvrir mon espace' : 'Créer mon profil'} <span aria-hidden>→</span></Link>
          </li>
          <li className="csf-step">
            <span className="csf-step__num">02</span>
            <h3>Être sélectionné</h3>
            <p>Les ADM composent les championnats à partir de la liste officielle des players.</p>
            <Link href="/csfmmph/championships" className="csf-text-link">Voir les compétitions <span aria-hidden>→</span></Link>
          </li>
          <li className="csf-step">
            <span className="csf-step__num">03</span>
            <h3>Écrire sa légende</h3>
            <p>Chaque résultat validé alimente votre palmarès, les classements et les archives.</p>
            <Link href="/csfmmph/hall-of-fame" className="csf-text-link">Explorer le Hall of Fame <span aria-hidden>→</span></Link>
          </li>
        </ol>
      </section>

      <section className="csf-history-cta">
        <div className="csf-history-cta__seal" aria-hidden>
          <CsfEmblem size={84} />
        </div>
        <div className="csf-history-cta__body">
          <div className="csf-kicker">Notre histoire</div>
          <h2 className="csf-h2">Chaque saison laisse une trace.</h2>
          <p className="csf-lead">
            Les archives conservent les champions, les classements finaux et les résultats de chaque
            édition. Dans cinq, dix ou quinze ans, tout sera encore là.
          </p>
        </div>
        <Link href="/csfmmph/championships" className="csf-btn csf-btn--gold">Consulter les archives</Link>
      </section>
    </>
  );
}
