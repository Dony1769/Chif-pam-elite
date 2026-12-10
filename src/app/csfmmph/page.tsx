import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';
import { CsfLogo, Empty, MatchMeta, MatchRow, SectionHead, StatusBadge } from '@/components/csfmmph/ui';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { listChampionships, listAnnouncements } from '@/server/csfmmph/data';
import {
  getPlatformStats,
  listLatestChampions,
  listRecentResults,
  listRecordHolders,
  listUpcomingMatches,
} from '@/server/csfmmph/home';

export const metadata: Metadata = {
  title: { absolute: 'CSFMMPH — Every player has a story. Every championship makes history.' },
};

export default async function CsfHomePage() {
  const [stats, championships, upcoming, results, champions, records, news] = await Promise.all([
    getPlatformStats(),
    listChampionships(),
    listUpcomingMatches(5),
    listRecentResults(5),
    listLatestChampions(4),
    listRecordHolders(4),
    listAnnouncements(3),
  ]);

  const active = championships.filter((c) => c.status === 'running' || c.status === 'registration_open');
  const highlighted = (active.length > 0 ? active : championships).slice(0, 4);

  return (
    <>
      <section className="csf-hero">
        <div className="csf-kicker">Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti</div>
        <h1 className="csf-hero-title">CSF<span>MMPH</span></h1>
        <p className="csf-lead">
          La fédération numérique du football compétitif FC Mobile en Haïti. Des championnats
          permanents, des résultats vérifiés, des trophées, et la mémoire de chaque player.
        </p>
        <div className="csf-actions">
          <Link href="/csfmmph/championships" className="csf-btn csf-btn--gold">Découvrir les championnats</Link>
          <Link href="/csfmmph/register" className="csf-btn csf-btn--ghost">Créer mon profil de player</Link>
          <Link href="/csfmmph/hall-of-fame" className="csf-btn csf-btn--ghost">Hall of Fame</Link>
        </div>
        <div className="csf-stats">
          <div className="csf-stat"><b>{stats.members}</b><span>Players inscrits</span></div>
          <div className="csf-stat"><b>{stats.championships}</b><span>Championnats</span></div>
          <div className="csf-stat"><b>{stats.matches}</b><span>Matchs validés</span></div>
          <div className="csf-stat"><b>{stats.seasons}</b><span>Saisons archivées</span></div>
        </div>
      </section>

      <section className="csf-section">
        <SectionHead
          kicker="Compétitions"
          title="Championnats actifs"
          action={<Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost csf-btn--sm">Tous les championnats</Link>}
        />
        {highlighted.length === 0 ? (
          <Empty>Les premiers championnats seront publiés par la direction de la CSFMMPH.</Empty>
        ) : (
          <div className="csf-grid">
            {highlighted.map((championship) => {
              const logo = csfPublicUrl(CSF_BUCKETS.championshipLogos, championship.logo_path);
              return (
                <Link key={championship.id} href={`/csfmmph/championships/${championship.slug}`} className="csf-card csf-card--link">
                  <div className="csf-card-head">
                    <div className="csf-team">
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="csf-logo csf-logo--lg" src={logo} alt="" />
                      ) : (
                        <span className="csf-logo csf-logo--lg csf-logo--ph">CSF</span>
                      )}
                      <h3 className="csf-card-title">{championship.name}</h3>
                    </div>
                    <StatusBadge status={championship.status} />
                  </div>
                  <p className="csf-card-text">
                    {championship.description || 'Championnat officiel de la communauté CSFMMPH.'}
                  </p>
                  <div className="csf-card-foot">
                    <span className="csf-small csf-muted">Saisons et archives</span>
                    <span className="csf-gold">Ouvrir ›</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <div className="csf-grid csf-grid--2">
        <section className="csf-section">
          <SectionHead kicker="Calendrier" title="Prochains matchs" />
          {upcoming.length === 0 ? (
            <Empty>Aucun match programmé pour le moment.</Empty>
          ) : (
            <div className="csf-section">
              {upcoming.map((match) => (
                <div key={match.id} className="csf-card">
                  <MatchRow match={match} />
                  <div className="csf-spread">
                    <MatchMeta match={match} />
                    <StatusBadge status={match.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="csf-section">
          <SectionHead kicker="Résultats" title="Derniers résultats validés" />
          {results.length === 0 ? (
            <Empty>Les résultats validés apparaîtront ici.</Empty>
          ) : (
            <div className="csf-section">
              {results.map((match) => (
                <div key={match.id} className="csf-card">
                  <MatchRow match={match} />
                  <div className="csf-spread">
                    <MatchMeta match={match} />
                    <StatusBadge status={match.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="csf-section">
        <SectionHead
          kicker="Héritage"
          title="Derniers champions"
          action={<Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost csf-btn--sm">Explorer l’histoire</Link>}
        />
        {champions.length === 0 ? (
          <Empty>Les premiers champions seront inscrits à la clôture de chaque saison.</Empty>
        ) : (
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
                  <span className="csf-gold">Palmarès ›</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="csf-grid csf-grid--2">
        <section className="csf-section">
          <SectionHead
            kicker="Livre des records"
            title="Players les plus remarquables"
            action={<Link href="/csfmmph/records" className="csf-btn csf-btn--ghost csf-btn--sm">Tous les records</Link>}
          />
          {records.length === 0 ? (
            <Empty>Les records seront calculés à partir des résultats validés.</Empty>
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
            <Empty>Aucune publication officielle pour le moment.</Empty>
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

      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div className="csf-hero-champion">
            <CsfEmblem size={64} />
            <div>
              <div className="csf-kicker">Notre histoire</div>
              <h2 className="csf-h2">Chaque saison laisse une trace.</h2>
              <p className="csf-lead">
                Les archives conservent les champions, les classements finaux et les résultats de chaque édition.
              </p>
            </div>
          </div>
          <Link href="/csfmmph/championships" className="csf-btn csf-btn--gold">Consulter les archives</Link>
        </div>
      </section>
    </>
  );
}
