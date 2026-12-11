import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { CsfLogo, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { csfPublicClient } from '@/server/csfmmph/client';
import { getMatch, getMatchResult, getSeason } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import { openDisputeAction } from '../../actions';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const match = await getMatch(id);
  const season = match ? await getSeason(match.season_id) : null;
  const title = season ? `Match · Saison ${season.label}` : 'Match';
  const description = 'Feuille de match officielle de la CSFMMPH.';
  return {
    title,
    description,
    alternates: { canonical: `/csfmmph/matches/${id}` },
    openGraph: { type: 'website', title, description, url: `/csfmmph/matches/${id}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const match = await getMatch(id);
  if (!match) notFound();

  const [season, result, session] = await Promise.all([getSeason(match.season_id), getMatchResult(id), getCsfSession()]);
  const db = csfPublicClient();

  const participationIds = [match.home_participation_id, match.away_participation_id].filter(Boolean) as string[];
  const empty = '00000000-0000-0000-0000-000000000000';
  const { data: parts } = db
    ? await db.from('csf_participations').select('id, logo_asset_id, csf_members(nickname, community_code)').in('id', participationIds.length ? participationIds : [empty])
    : { data: [] };
  const assetIds = (parts ?? []).map((p) => p.logo_asset_id).filter(Boolean) as string[];
  const { data: assets } = db
    ? await db.from('csf_participation_assets').select('id, storage_path').in('id', assetIds.length ? assetIds : [empty])
    : { data: [] };
  const assetMap = new Map((assets ?? []).map((a) => [a.id, a.storage_path as string]));
  const partMap = new Map((parts ?? []).map((p) => [p.id, p]));

  const side = (participationId: string | null) => {
    if (!participationId) return null;
    const participation = partMap.get(participationId);
    const member = participation?.csf_members as { nickname?: string; community_code?: string } | null;
    return {
      nickname: member?.nickname ?? 'À déterminer',
      code: member?.community_code ?? '',
      logo: participation?.logo_asset_id ? assetMap.get(participation.logo_asset_id) ?? null : null,
    };
  };

  const home = side(match.home_participation_id);
  const away = side(match.away_participation_id);
  const played = result?.home_score !== undefined && result?.home_score !== null;

  return (
    <>
      <section className="csf-hero csf-hero--compact csf-match-hero">
        <Breadcrumbs items={[
          { href: '/csfmmph/championships', label: 'Championnats' },
          ...(season ? [{ href: `/csfmmph/seasons/${season.id}`, label: `Saison ${season.label}` }] : []),
          { label: 'Match' },
        ]} />
        <div className="csf-kicker">{match.round_label || (match.matchday ? `Journée ${match.matchday}` : 'Match officiel')}</div>
        <div className="csf-spread">
          <div className="csf-match" style={{ flex: 1, border: 0, background: 'transparent', padding: 0 }}>
            <div className="csf-match-side">
              <CsfLogo path={home?.logo ?? null} name={home?.nickname ?? '?'} size="lg" />
              <div>
                <div className="csf-h3">{home?.nickname ?? 'À déterminer'}</div>
                {home?.code ? <div className="csf-small csf-muted">{home.code}</div> : null}
              </div>
            </div>
            <div className="csf-score" style={{ fontSize: 26 }}>
              {played ? `${result?.home_score} – ${result?.away_score}` : 'vs'}
              {result?.home_penalties !== null && result?.home_penalties !== undefined ? (
                <small>({result.home_penalties}–{result.away_penalties} tab)</small>
              ) : null}
            </div>
            <div className="csf-match-side csf-match-side--away">
              <CsfLogo path={away?.logo ?? null} name={away?.nickname ?? '?'} size="lg" />
              <div>
                <div className="csf-h3">{away?.nickname ?? 'À déterminer'}</div>
                {away?.code ? <div className="csf-small csf-muted">{away.code}</div> : null}
              </div>
            </div>
          </div>
          <div className="csf-actions">
            <StatusBadge status={match.status} />
            {season ? (
              <Link href={`/csfmmph/seasons/${season.id}`} className="csf-btn csf-btn--ghost csf-btn--sm">Saison {season.label}</Link>
            ) : null}
            <ShareLinks
              url={csfAbsoluteUrl(`/csfmmph/matches/${match.id}`)}
              title={`${home?.nickname ?? 'Match'} — ${away?.nickname ?? 'Match'}`}
              text={`${home?.nickname ?? 'Match'} vs ${away?.nickname ?? 'Match'} · CSFMMPH`}
              label="Partager"
            />
          </div>
        </div>
        <div className="csf-stats">
          <div className="csf-stat"><b>{match.scheduled_at ? formatDate(match.scheduled_at) : '—'}</b><span>Date prévue</span></div>
          <div className="csf-stat"><b>{match.status === 'validated' ? formatDate(match.updated_at) : '—'}</b><span>Validation</span></div>
          <div className="csf-stat"><b>{match.stage}</b><span>Phase</span></div>
        </div>
      </section>

      {result ? (
        <section className="csf-section">
          <SectionHead kicker="Résultat" title="Feuille de match" />
          <div className="csf-card">
            <div className="csf-spread">
              <span className="csf-small csf-muted">Soumis le {formatDate(result.created_at)}</span>
              <StatusBadge status={result.validated_at ? 'validated' : 'submitted'} />
            </div>
            {result.note ? <p className="csf-card-text">{result.note}</p> : null}
          </div>
        </section>
      ) : null}

      {session && match.status !== 'cancelled' ? (
        <section className="csf-section">
          <SectionHead kicker="Contestation" title="Signaler un problème" />
          <form className="csf-card csf-form" action={openDisputeAction}>
            <input type="hidden" name="matchId" value={match.id} />
            <div className="csf-field">
              <label className="csf-label" htmlFor="reason">Motif de la contestation</label>
              <textarea className="csf-textarea" id="reason" name="reason" required maxLength={500} />
              <span className="csf-hint">
                Seuls les participants du match peuvent ouvrir une contestation. La direction est notifiée.
              </span>
            </div>
            <button className="csf-btn csf-btn--danger" type="submit">Ouvrir une contestation</button>
          </form>
        </section>
      ) : null}
    </>
  );
}
