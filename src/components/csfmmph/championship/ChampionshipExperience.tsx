'use client';

import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { StatusBadge } from '@/components/csfmmph/ui';
import { championshipTabs, type TabId } from '@/lib/csfmmph/championship-tabs';
import { matchdaysOf } from '@/lib/csfmmph/championship-view';
import { isChampionsLeague } from '@/lib/csfmmph/cycle';
import { competitionAccent, competitionCrestCode, competitionIdentity } from '@/lib/csfmmph/identity';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import { KnockoutPanel } from './KnockoutPanel';
import { MatchesPanel } from './MatchesPanel';
import { OverviewPanel } from './OverviewPanel';
import { SeasonXiPanel } from './SeasonXiPanel';
import { StandingsPanel } from './StandingsPanel';
import { StatsPanel } from './StatsPanel';
import { SeasonSelector } from './SeasonSelector';

export function ChampionshipExperience({
  data,
  canManage,
  manageUrl,
  initialTab,
  shareUrl,
}: {
  data: ChampionshipPageData;
  canManage: boolean;
  manageUrl: string | null;
  initialTab: TabId;
  shareUrl: string;
}) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [matchday, setMatchday] = useState<number | 'all'>('all');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const { championship, season, summary } = data;
  const identity = competitionIdentity(championship);
  const accent = competitionAccent(championship);
  const hasGroupPhase = useMemo(
    () => data.phases.some((phase) => phase.phaseType === 'group'),
    [data.phases],
  );
  const hasKnockoutPhase = useMemo(
    () => isChampionsLeague(championship)
      || data.phases.some((phase) => phase.phaseType === 'knockout')
      || data.matches.some((match) => match.stage === 'knockout' || match.stage === 'playoff'),
    [championship, data.phases, data.matches],
  );
  const tournamentView = accent === 'champions' || hasGroupPhase;
  const TABS = useMemo(
    () => championshipTabs(accent, hasGroupPhase, hasKnockoutPhase),
    [accent, hasGroupPhase, hasKnockoutPhase],
  );
  const logo = csfPublicUrl(CSF_BUCKETS.championshipLogos, championship.logo_path);
  const matchdays = useMemo(() => matchdaysOf(data.matches), [data.matches]);

  const selectTab = useCallback((next: TabId) => {
    setTab(next);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', next);
      const query = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    }
  }, []);

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((item) => item.id === tab);
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const next = TABS[(index + delta + TABS.length) % TABS.length];
      selectTab(next.id);
      tabRefs.current[TABS.indexOf(next)]?.focus();
    }
    if (event.key === 'Home') {
      event.preventDefault();
      selectTab(TABS[0].id);
      tabRefs.current[0]?.focus();
    }
    if (event.key === 'End') {
      event.preventDefault();
      const last = TABS[TABS.length - 1];
      selectTab(last.id);
      tabRefs.current[TABS.length - 1]?.focus();
    }
  }, [TABS, tab, selectTab]);

  const manageHref = manageUrl
    ? (participationId: string) => `${manageUrl}#participant-${participationId}`
    : null;

  return (
    <div className="csf-ch" data-accent={accent} data-motion={accent === 'champions' ? 'champions' : undefined}>
      <header className="csf-ch-hero">
        <div className="csf-ch-hero__glow" aria-hidden />
        <div className="csf-ch-hero__top">
          <div className="csf-ch-crest">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" width={96} height={96} loading="eager" decoding="async" />
            ) : (
              <span className="csf-ch-crest__fallback" aria-hidden>
                {competitionCrestCode(championship.name, championship.short_name)}
              </span>
            )}
          </div>

          <div className="csf-ch-hero__id">
            <p className="csf-ch-hero__kicker">
              {identity.region}
              {identity.country ? <span className="csf-ch-hero__country"> · {identity.country}</span> : null}
            </p>
            <h1 className="csf-ch-hero__name">{championship.name}</h1>
            <p className="csf-ch-hero__tagline">{championship.description || identity.tagline}</p>
            <div className="csf-ch-hero__meta">
              {season ? <StatusBadge status={season.status} /> : <StatusBadge status={championship.status} />}
              {season && season.edition_no && season.edition_no !== season.label ? (
                <span className="csf-ch-pill">Édition {season.edition_no}</span>
              ) : null}
              {season ? <span className="csf-ch-pill">{season.label}</span> : null}
            </div>
          </div>

          <div className="csf-ch-hero__actions">
            <SeasonSelector
              slug={championship.slug}
              seasons={data.seasons}
              currentId={season?.id ?? null}
              tab={tab}
            />
            <div className="csf-ch-hero__buttons">
              <ShareLinks
                url={shareUrl}
                title={championship.name}
                text={`Suivez ${championship.name} sur CSFMMPH.`}
                label="Partager"
              />
              {season?.status === 'registration' ? (
                <Link href={`/csfmmph/competitions/${season.id}`} className="csf-btn csf-btn--gold csf-btn--sm">
                  Rejoindre
                </Link>
              ) : null}
              {season && (season.status === 'archived' || season.status === 'completed') ? (
                <Link href={`/csfmmph/seasons/${season.id}/ceremony`} className="csf-btn csf-btn--ghost csf-btn--sm">
                  Cérémonie
                </Link>
              ) : null}
              <Link href={`/csfmmph/championships/${championship.slug}/history`} className="csf-btn csf-btn--ghost csf-btn--sm">
                Palmarès
              </Link>
              {canManage && manageUrl ? (
                <Link href={manageUrl} className="csf-btn csf-btn--gold csf-btn--sm" data-csf-tour="championship-manage">
                  Gérer
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        <dl className="csf-ch-kpis">
          <div className="csf-ch-kpi">
            <dt>Participants</dt>
            <dd>{summary.participants}</dd>
          </div>
          <div className="csf-ch-kpi">
            <dt>Matchs joués</dt>
            <dd>{summary.matchesPlayed}</dd>
          </div>
          <div className="csf-ch-kpi">
            <dt>Buts</dt>
            <dd>{summary.goals}</dd>
          </div>
          <div className="csf-ch-kpi">
            <dt>Journée</dt>
            <dd>{summary.currentMatchday ?? '—'}<span>{summary.totalMatchdays ? `/${summary.totalMatchdays}` : ''}</span></dd>
          </div>
        </dl>
      </header>

      <div className="csf-ch-tabbar">
        <div className="csf-ch-tabs" role="tablist" aria-label="Sections du championnat" onKeyDown={onKeyDown}>
          {TABS.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => { tabRefs.current[index] = element; }}
              type="button"
              role="tab"
              id={`csf-ch-tab-${item.id}`}
              aria-controls="csf-ch-panel"
              aria-selected={tab === item.id}
              tabIndex={tab === item.id ? 0 : -1}
              className={`csf-ch-tabs__btn${tab === item.id ? ' is-active' : ''}`}
              onClick={() => selectTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'matches' && matchdays.length > 0 ? (
          <div className="csf-ch-matchdays" role="group" aria-label="Filtrer les matchs par journée">
            <span className="csf-ch-matchdays__label">Journées</span>
            <button
              type="button"
              className={`csf-ch-matchday${matchday === 'all' ? ' is-active' : ''}`}
              aria-pressed={matchday === 'all'}
              onClick={() => setMatchday('all')}
            >
              Toutes
            </button>
            {matchdays.map((value) => (
              <button
                key={value}
                type="button"
                className={`csf-ch-matchday${matchday === value ? ' is-active' : ''}${summary.currentMatchday === value ? ' is-current' : ''}`}
                aria-pressed={matchday === value}
                aria-label={`Journée ${value}`}
                onClick={() => setMatchday(value)}
              >
                J{value}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div
        className="csf-ch-panel"
        id="csf-ch-panel"
        role="tabpanel"
        aria-labelledby={`csf-ch-tab-${tab}`}
        tabIndex={0}
        key={tab}
      >
        {tab === 'overview' ? (
          <OverviewPanel
            data={data}
            canManage={canManage}
            slug={championship.slug}
            seasonId={season?.id ?? null}
          />
        ) : null}
        {tab === 'standings' ? (
          <StandingsPanel
            data={data}
            canManage={canManage}
            manageHref={manageHref}
          />
        ) : null}
        {tab === 'xi' ? <SeasonXiPanel data={data} /> : null}
        {tab === 'matches' ? (
          <MatchesPanel
            data={data}
            matchday={matchday}
            canManage={canManage}
            slug={championship.slug}
            seasonId={season?.id ?? null}
            champions={tournamentView}
          />
        ) : null}
        {tab === 'knockout' ? (
          <KnockoutPanel
            data={data}
            canManage={canManage}
            slug={championship.slug}
            seasonId={season?.id ?? null}
          />
        ) : null}
        {tab === 'stats' ? <StatsPanel data={data} /> : null}
      </div>
    </div>
  );
}
