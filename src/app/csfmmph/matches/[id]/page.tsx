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
import { ActionForm } from '@/components/csfmmph/ActionForm';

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
    ? await db
      .from('csf_participations')
      .select('id, logo_asset_id, club_name_snapshot, csf_members!csf_participations_member_id_fkey(nickname, community_code)')
      .in('id', participationIds.length ? participationIds : [empty])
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
    const club = (participation?.club_name_snapshot as string | null) ?? null;
    return {
      nickname: member?.nickname ?? 'À déterminer',
      meta: [member?.community_code, club].filter(Boolean).join(' · '),
      logo: participation?.logo_asset_id ? assetMap.get(participation.logo_asset_id) ?? null : null,
    };
  };

  const home = side(match.home_participation_id);
  const away = side(match.away_participation_id);
  const played = result?.home_score !== undefined && result?.home_score !== null;
  const penalties = result?.home_penalties !== null && result?.home_penalties !== undefined;

  return (
    <>
      <section className="csf-cinema csf-match-hero" data-csf-tour="match-sheet">
        <div className="csf-cinema__inner">
        <Breadcrumbs items={[
          { href: '/csfmmph/championships', label: 'Championnats' },
          ...(season ? [{ href: `/csfmmph/seasons/${season.id}`, label: `Saison ${season.label}` }] : []),
          { label: 'Match' },
        ]} />
        <div className="csf-kicker">{match.round_label || (match.matchday ? `Journée ${match.matchday}` : 'Match officiel')}</div>

        <div className="csf-matchboard">
          <div className="csf-matchboard__side">
            <CsfLogo path={home?.logo ?? null} name={home?.nickname ?? '?'} size="lg" />
            <div className="csf-matchboard__names">
              <span className="csf-matchboard__name">{home?.nickname ?? 'À déterminer'}</span>
              {home?.meta ? <span className="csf-matchboard__club">{home.meta}</span> : null}
            </div>
          </div>

          <div className="csf-matchboard__score">
            <span className="csf-matchboard__digits">
              {played ? `${result?.home_score} – ${result?.away_score}` : 'vs'}
            </span>
            {penalties ? <span className="csf-matchboard__pens">{result.home_penalties}–{result.away_penalties} tab</span> : null}
            <span className="csf-matchboard__status"><StatusBadge status={match.status} /></span>
          </div>

          <div className="csf-matchboard__side csf-matchboard__side--away">
            <CsfLogo path={away?.logo ?? null} name={away?.nickname ?? '?'} size="lg" />
            <div className="csf-matchboard__names">
              <span className="csf-matchboard__name">{away?.nickname ?? 'À déterminer'}</span>
              {away?.meta ? <span className="csf-matchboard__club">{away.meta}</span> : null}
            </div>
          </div>
        </div>

        <div className="csf-matchboard__meta">
          <span>{match.scheduled_at ? formatDate(match.scheduled_at) : 'Date à confirmer'}</span>
          <span>{match.stage}</span>
          {season ? <span>Saison {season.label}</span> : null}
          {match.status === 'validated' ? <span>Validé le {formatDate(match.updated_at)}</span> : null}
        </div>

        <div className="csf-actions">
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
          <details className="csf-disclosure">
            <summary>Signaler un problème sur ce match</summary>
            <div className="csf-disclosure__body">
              <ActionForm className="csf-form" action={openDisputeAction}>
                <input type="hidden" name="matchId" value={match.id} />
                <div className="csf-field">
                  <label className="csf-label" htmlFor="reason">Motif de la contestation</label>
                  <textarea className="csf-textarea" id="reason" name="reason" required maxLength={500} />
                  <span className="csf-hint">
                    Seuls les participants du match peuvent ouvrir une contestation. La direction est notifiée.
                  </span>
                </div>
                <button className="csf-btn csf-btn--danger" type="submit">Ouvrir une contestation</button>
              </ActionForm>
            </div>
          </details>
        </section>
      ) : null}
    </>
  );
}
