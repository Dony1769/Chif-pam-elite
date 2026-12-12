import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CycleSetupForm } from '@/components/csfmmph/admin/CycleSetupForm';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { CYCLE_STAGE_LABELS, cycleStage, findCycleChampionships, isSeasonFinished, isSeasonFull } from '@/lib/csfmmph/cycle';
import type { CsfChampionship, CsfSeason } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { closeCycleAction, createSeasonCycleAction, launchCycleAction } from '../../competition-actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Saison · Administration', robots: { index: false, follow: false } };

type Progress = {
  participants: number;
  capacity: number | null;
  matches: number;
  closedMatches: number;
};

function nextLabel(label: string | null) {
  const year = new Date().getFullYear() + 1;
  if (label && /^\d{4}$/.test(label)) return String(Number(label) + 1);
  return String(year);
}

export default async function SeasonAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!session.isPrincipal) redirect('/csfmmph/dashboard?error=droits');

  const supabase = await csfServerClient();
  const [{ data: championships }, { data: seasons }, { data: settings }, { data: rules }] = await Promise.all([
    supabase.from('csf_championships').select('*').order('sort_order').order('name'),
    supabase.from('csf_seasons').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('csf_season_registration_settings').select('*').limit(2000),
    supabase.from('csf_championship_qualification_rules').select('*').eq('active', true),
  ]);

  const championshipList = (championships ?? []) as CsfChampionship[];
  const { main, championsLeague } = findCycleChampionships(championshipList);
  const mainIds = new Set(main.map((championship) => championship.id));
  const seasonList = (seasons ?? []) as CsfSeason[];

  const cycleLabels = [...new Set(
    seasonList
      .filter((season) => season.edition_no && mainIds.has(season.championship_id))
      .map((season) => season.edition_no as string),
  )];
  const currentLabel = cycleLabels[0] ?? null;
  const cycleSeasons = currentLabel
    ? seasonList.filter((season) => season.edition_no === currentLabel && mainIds.has(season.championship_id))
    : [];
  const clSeason = currentLabel && championsLeague
    ? seasonList.find((season) => season.edition_no === currentLabel && season.championship_id === championsLeague.id) ?? null
    : null;

  const settingsBySeason = new Map((settings ?? []).map((row) => [row.season_id as string, row]));
  const seasonIds = [...cycleSeasons.map((season) => season.id), ...(clSeason ? [clSeason.id] : [])];
  const { data: matchRows } = seasonIds.length > 0
    ? await supabase.from('csf_matches').select('season_id, status').in('season_id', seasonIds)
    : { data: [] as Array<{ season_id: string; status: string }> };
  const matchesBySeason = new Map<string, Array<{ status: string }>>();
  for (const match of matchRows ?? []) {
    const list = matchesBySeason.get(match.season_id as string) ?? [];
    list.push({ status: match.status as string });
    matchesBySeason.set(match.season_id as string, list);
  }

  const progressFor = (season: CsfSeason): Progress => {
    const matches = matchesBySeason.get(season.id) ?? [];
    return {
      participants: season.participant_count,
      capacity: (settingsBySeason.get(season.id)?.max_participants as number | null | undefined) ?? null,
      matches: matches.length || season.match_count,
      closedMatches: matches.filter((match) => ['validated', 'forfeit', 'cancelled'].includes(match.status)).length,
    };
  };

  const progress = cycleSeasons.map(progressFor);
  const clProgress = clSeason ? progressFor(clSeason) : null;
  const mainArchived = cycleSeasons.length > 0 && cycleSeasons.every((season) => season.status === 'archived');
  const archived = mainArchived && (!clSeason || clSeason.status === 'archived');
  const mainFinished = progress.length > 0 && progress.every(isSeasonFinished);
  const clFinished = !clProgress || isSeasonFinished(clProgress);
  const allFinished = mainFinished && clFinished;
  let stage = cycleStage(progress, archived);
  if (!archived && mainFinished && clProgress && clProgress.matches === 0) stage = 'running';
  else if (!archived && mainFinished && clProgress && !isSeasonFinished(clProgress)) stage = 'running';
  else if (!archived && mainFinished && clFinished) stage = 'ready_to_close';
  const allFull = progress.length > 0 && progress.every(isSeasonFull);
  const currentCapacity = cycleSeasons.length > 0 ? progressFor(cycleSeasons[0]).capacity : null;

  const sourceRules = championsLeague
    ? (rules ?? []).filter((rule) => rule.target_championship_id === championsLeague.id && mainIds.has(rule.source_championship_id as string))
    : [];
  const directDefault = Math.max(0, ...sourceRules.filter((rule) => rule.qualification_type === 'direct').map((rule) => rule.position_to as number));
  const playoffDefault = Math.max(0, ...sourceRules.filter((rule) => rule.qualification_type === 'playoff').map((rule) => (rule.position_to as number) - (rule.position_from as number) + 1));
  const hasPrevious = seasonList.some((season) => mainIds.has(season.championship_id) && season.status === 'archived');

  return (
    <>
      <section className="csf-hero csf-hero--compact csf-cycle-hero">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Saison</div>
            <h1 className="csf-h1">{currentLabel ? `Saison ${currentLabel}` : 'Le cycle de la CSFMMPH'}</h1>
            <p className="csf-small csf-muted">
              Une seule action renouvelle tous les championnats principaux. Les anciennes saisons restent intactes dans l’histoire.
            </p>
            {currentLabel ? (
              <div className="csf-row">
                <span className={`csf-cycle-pill csf-cycle-pill--${stage}`}>{CYCLE_STAGE_LABELS[stage]}</span>
                <span className="csf-small csf-muted">{main.length} championnat(s) principal(aux)</span>
              </div>
            ) : null}
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Administration</Link>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      {!currentLabel || archived ? (
        <section className="csf-section" data-csf-tour="cycle-setup">
          <SectionHead
            kicker="Nouvelle saison"
            title="Un clic, tous les championnats."
            action={currentLabel ? <span className="csf-small csf-muted">Dernière : {currentLabel}</span> : undefined}
          />
          {main.length < 2 || !championsLeague ? (
            <Empty>
              Configurez d’abord au moins deux championnats principaux et une Ligue des Champions dans la section ci-dessous.
            </Empty>
          ) : (
            <CycleSetupForm
              action={createSeasonCycleAction}
              defaultLabel={nextLabel(currentLabel)}
              defaultCapacity={currentCapacity ?? 18}
              defaultDirect={directDefault || 4}
              defaultPlayoff={playoffDefault || 2}
              hasPrevious={hasPrevious}
            />
          )}
        </section>
      ) : (
        <>
          <section className="csf-section" data-csf-tour="cycle-overview">
            <SectionHead kicker="Vue du cycle" title="Les championnats avancent ensemble." />
            <div className="csf-cycle-grid">
              {main.map((championship) => {
                const season = cycleSeasons.find((row) => row.championship_id === championship.id);
                if (!season) return null;
                const item = progressFor(season);
                const ratio = item.capacity ? Math.min(100, Math.round((item.participants / item.capacity) * 100)) : 0;
                const matchRatio = item.matches ? Math.round((item.closedMatches / item.matches) * 100) : 0;
                return (
                  <article key={championship.id} className="csf-cycle-card">
                    <div className="csf-cycle-card__head">
                      <div>
                        <div className="csf-kicker">{championship.short_name || 'Championnat principal'}</div>
                        <h2 className="csf-card-title">{championship.name}</h2>
                      </div>
                      <StatusBadge status={season.status} />
                    </div>
                    <div className="csf-cycle-metric">
                      <span>Players</span>
                      <b>{item.participants} / {item.capacity ?? '∞'}</b>
                    </div>
                    <div className="csf-progress" aria-hidden><span style={{ width: `${ratio}%` }} /></div>
                    <div className="csf-cycle-metric">
                      <span>Matchs fermés</span>
                      <b>{item.closedMatches} / {item.matches}</b>
                    </div>
                    <div className="csf-progress csf-progress--matches" aria-hidden><span style={{ width: `${matchRatio}%` }} /></div>
                    <div className="csf-cycle-card__foot">
                      <span className="csf-small csf-muted">
                        {formatDate(season.start_date)} → {formatDate(season.end_date)}
                      </span>
                      <Link href={`/csfmmph/admin/championships/${championship.id}?season=${season.id}`} className="csf-text-link">
                        Gérer <span aria-hidden>→</span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            {clSeason && clProgress ? (
              <article className="csf-cycle-card csf-cycle-card--cl">
                <div className="csf-cycle-card__head">
                  <div>
                    <div className="csf-kicker">Qualification</div>
                    <h2 className="csf-card-title">{championsLeague?.name}</h2>
                  </div>
                  <StatusBadge status={clSeason.status} />
                </div>
                <div className="csf-cycle-metric">
                  <span>Qualifiés placés</span>
                  <b>{clProgress.participants} / {clProgress.capacity ?? '∞'}</b>
                </div>
                <div className="csf-progress csf-progress--cl" aria-hidden>
                  <span style={{ width: `${clProgress.capacity ? Math.min(100, Math.round((clProgress.participants / clProgress.capacity) * 100)) : 0}%` }} />
                </div>
                <p className="csf-small csf-muted">
                  Les qualifiés directs et les barragistes sont placés automatiquement à la clôture des championnats.
                </p>
                <Link href={`/csfmmph/admin/championships/${championsLeague?.id}?season=${clSeason.id}`} className="csf-text-link">
                  Ouvrir la Ligue des Champions <span aria-hidden>→</span>
                </Link>
              </article>
            ) : null}
          </section>

          <section className="csf-section csf-cycle-actions" data-csf-tour="cycle-actions">
            <SectionHead kicker="Décision" title="Faire avancer la saison." />
            <div className="csf-card csf-cycle-action-card">
              <div>
                <h3 className="csf-card-title">
                  {mainFinished && clProgress && clProgress.matches === 0
                    ? 'La Ligue des Champions attend ses qualifiés.'
                    : stage === 'registration'
                      ? 'Les effectifs se remplissent.'
                      : stage === 'ready'
                        ? 'Tous les championnats sont complets.'
                        : stage === 'running'
                          ? mainArchived ? 'La Ligue des Champions est en cours.' : 'La saison est en cours.'
                          : 'Tous les matchs sont fermés.'}
                </h3>
                <p className="csf-small csf-muted">
                  {mainFinished && clProgress && clProgress.matches === 0
                    ? 'Les championnats principaux sont clôturés. La Ligue des Champions sera lancée dès que tous les qualifiés seront placés.'
                    : stage === 'registration'
                      ? 'La plateforme attend le nombre de players configuré dans chaque championnat principal.'
                      : stage === 'ready'
                        ? 'Les calendriers peuvent être générés pour tous les championnats en une seule action.'
                        : stage === 'running'
                          ? mainArchived
                            ? 'Les résultats de la Ligue des Champions alimentent son classement. La clôture sera disponible quand tous ses matchs seront fermés.'
                            : 'Les résultats validés alimentent les classements. La clôture sera disponible quand tous les matchs seront fermés.'
                          : 'La clôture calcule les classements, attribue les trophées, archive la saison et place les qualifiés.'}
                </p>
              </div>
              <div className="csf-actions">
                {allFull && !allFinished && stage !== 'running' ? (
                  <ActionForm action={launchCycleAction}>
                    <input type="hidden" name="label" value={currentLabel ?? ''} />
                    <button className="csf-btn csf-btn--gold" type="submit">Lancer les calendriers</button>
                  </ActionForm>
                ) : null}
                {allFinished ? (
                  <ActionForm action={closeCycleAction}>
                    <input type="hidden" name="label" value={currentLabel ?? ''} />
                    <button className="csf-btn csf-btn--gold" type="submit">{mainArchived ? 'Clôturer la Ligue des Champions' : 'Clôturer la saison'}</button>
                  </ActionForm>
                ) : null}
                {mainArchived && clProgress && clProgress.matches === 0 && isSeasonFull(clProgress) ? (
                  <ActionForm action={closeCycleAction}>
                    <input type="hidden" name="label" value={currentLabel ?? ''} />
                    <button className="csf-btn csf-btn--gold" type="submit">Lancer la Ligue des Champions</button>
                  </ActionForm>
                ) : null}
                {!allFull && stage === 'registration' ? (
                  <span className="csf-small csf-muted">En attente des effectifs complets.</span>
                ) : null}
              </div>
            </div>
          </section>
        </>
      )}

      <section className="csf-card csf-cycle-config" data-csf-tour="cycle-championships">
        <div className="csf-cycle-config-head">
          <div>
            <div className="csf-kicker">Configuration</div>
            <b>Championnats du cycle</b>
            <p className="csf-small csf-muted">
              Les championnats de type <strong>Ligue</strong> sont principaux. La compétition dont le nom contient
              <strong> Champions</strong> reçoit les qualifications.
            </p>
          </div>
          <Link href="/csfmmph/admin/championships/new" className="csf-btn csf-btn--ghost csf-btn--sm">
            Nouveau championnat
          </Link>
        </div>
        <div className="csf-cycle-config-grid">
          {main.map((championship) => (
            <div key={championship.id} className="csf-cycle-config-row">
              <span>{championship.name}</span>
              <span className="csf-cycle-pill">Principal</span>
            </div>
          ))}
          {championsLeague ? (
            <div className="csf-cycle-config-row">
              <span>{championsLeague.name}</span>
              <span className="csf-cycle-pill">Ligue des Champions</span>
            </div>
          ) : (
            <div className="csf-cycle-config-row">
              <span>Aucune Ligue des Champions détectée.</span>
              <span className="csf-small csf-muted">Nom contenant « Champions »</span>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
