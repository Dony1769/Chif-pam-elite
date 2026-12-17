import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { Empty, SectionHead } from '@/components/csfmmph/ui';
import { pushAuthorizationLabel } from '@/lib/csfmmph/push-auth';
import { csfServerClient } from '@/server/csfmmph/client';
import { pushConfigurationProblem } from '@/server/csfmmph/push';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { dispatchPushAction, retryPushAction } from './actions';

export const metadata: Metadata = {
  title: 'Notifications push · Administration',
  robots: { index: false, follow: false },
};

type PushStatus = {
  subscriptions: number;
  pending: number;
  retrying: number;
  abandoned: number;
  sent_24h: number;
  sent_7d: number;
  max_attempts: number;
  last_sent_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
};

type PushRow = {
  id: number;
  kind: string;
  title: string;
  body: string;
  url: string;
  member_nickname: string | null;
  created_at: string;
  sent_at: string | null;
  attempts: number;
  last_error: string | null;
};

const KIND_LABELS: Record<string, string> = {
  news: 'Communiqué',
  registration: 'Inscriptions',
  result: 'Résultat',
  season: 'Saison',
  trophy: 'Trophée',
  hall: 'Hall of Fame',
};

function formatStamp(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

function stateOf(row: PushRow, maxAttempts: number) {
  if (row.sent_at) return { label: 'Livrée', variant: 'csf-badge csf-badge--gold' };
  if (row.attempts >= maxAttempts) return { label: 'Abandonnée', variant: 'csf-badge csf-badge--danger' };
  if (row.attempts > 0) return { label: `Échec ×${row.attempts}`, variant: 'csf-badge csf-badge--danger' };
  return { label: 'En attente', variant: 'csf-badge' };
}

export default async function AdminPushPage() {
  await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const [{ data: statusData, error: statusError }, { data: recentData }] = await Promise.all([
    supabase.rpc('csf_push_status'),
    supabase.rpc('csf_push_recent', { p_limit: 25 }),
  ]);

  const status = (statusData ?? null) as PushStatus | null;
  const rows = (recentData ?? []) as PushRow[];
  const maxAttempts = status?.max_attempts ?? 5;
  const configProblem = pushConfigurationProblem();
  const tokenLabel = pushAuthorizationLabel();

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Diffusion</div>
            <h1 className="csf-h1">Notifications push</h1>
            <p className="csf-small csf-muted">
              Chaque événement (communiqué, inscriptions, résultat validé, clôture, trophée, Hall of Fame)
              dépose une ligne dans la file. L’envoi part immédiatement après l’action, le cron de 04:00 UTC
              rattrape les lignes restantes.
            </p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
      </section>

      {statusError ? (
        <div className="csf-alert csf-alert--error">
          Base de données en retard : les fonctions d’état du service push sont absentes.
          Appliquez la migration 20261229120000 puis rechargez cette page.
        </div>
      ) : null}

      {configProblem ? (
        <div className="csf-alert csf-alert--error">
          Aucun envoi ne peut partir : {configProblem}
        </div>
      ) : null}

      {tokenLabel ? (
        <p className="csf-small csf-muted">
          Route de diffusion protégée par <code>{tokenLabel}</code>. Toute variable configurée est acceptée :
          ajouter <code>PUSH_API_TOKEN</code> n’invalide pas le <code>CRON_SECRET</code> du cron Vercel.
        </p>
      ) : (
        <div className="csf-alert csf-alert--info">
          Aucun jeton de diffusion n’est configuré : la route <code>/api/csfmmph/push/dispatch</code> refuse
          les appels anonymes et le cron Vercel n’enverra rien. Définissez <code>PUSH_API_TOKEN</code>
          (ou <code>CRON_SECRET</code>) dans Vercel.
        </div>
      )}

      <section className="csf-section">
        <div className="csf-app-kpis">
          <div className="csf-app-kpi" data-tone="total">
            <b data-count={status?.subscriptions ?? 0}>{status?.subscriptions ?? 0}</b>
            <span>Abonnés</span>
          </div>
          <div className="csf-app-kpi" data-tone="open">
            <b data-count={status?.pending ?? 0}>{status?.pending ?? 0}</b>
            <span>En file</span>
          </div>
          <div className="csf-app-kpi" data-tone="rejected">
            <b data-count={status?.retrying ?? 0}>{status?.retrying ?? 0}</b>
            <span>En échec</span>
          </div>
          <div className="csf-app-kpi" data-tone="rejected">
            <b data-count={status?.abandoned ?? 0}>{status?.abandoned ?? 0}</b>
            <span>Abandonnées</span>
          </div>
          <div className="csf-app-kpi" data-tone="accepted">
            <b data-count={status?.sent_24h ?? 0}>{status?.sent_24h ?? 0}</b>
            <span>Livrées 24 h</span>
          </div>
        </div>
      </section>

      <section className="csf-section">
        <SectionHead
          kicker="Diffusion"
          title="Envoyer la file maintenant"
          action={<span className="csf-small csf-muted">Dernier envoi : {formatStamp(status?.last_sent_at ?? null)}</span>}
        />
        <ActionForm
          className="csf-card csf-form"
          action={dispatchPushAction}
          confirm={{
            title: 'Envoyer les notifications en attente ?',
            body: 'Chaque ligne en attente part vers les appareils abonnés. Les échecs restent en file pour une nouvelle tentative ; un abonnement mort (404/410) est supprimé.',
            details: [
              { label: 'File', value: `${status?.pending ?? 0} ligne(s) en attente` },
              { label: 'Tentatives', value: `${maxAttempts} avant abandon` },
            ],
            confirmLabel: 'Envoyer maintenant',
            note: 'Le cron quotidien fait le même travail à 04:00 UTC ; ce bouton ne sert qu’à ne pas attendre.',
          }}
        >
          <button type="submit" className="csf-btn csf-btn--primary" data-sfx="tap">Envoyer la file</button>
        </ActionForm>

        {status?.last_error ? (
          <div className="csf-alert csf-alert--error">
            <span>
              Dernière erreur ({formatStamp(status.last_error_at)}) : {status.last_error}
            </span>
          </div>
        ) : null}
      </section>

      <section className="csf-section" data-csf-tour="push-queue">
        <SectionHead kicker="Traçabilité" title={`${rows.length} dernière(s) ligne(s)`} />
        {rows.length === 0 ? (
          <Empty title="File vide">
            Aucune notification n’a encore été déposée. Publiez un communiqué ou validez un résultat pour
            alimenter la file.
          </Empty>
        ) : (
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr>
                  <th scope="col">Déposée</th>
                  <th scope="col">Événement</th>
                  <th scope="col">Message</th>
                  <th scope="col">Destinataire</th>
                  <th scope="col">État</th>
                  <th scope="col">Dernière erreur</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const state = stateOf(row, maxAttempts);
                  return (
                    <tr key={row.id}>
                      <td data-label="Déposée">{formatStamp(row.created_at)}</td>
                      <td data-label="Événement">{KIND_LABELS[row.kind] ?? row.kind}</td>
                      <td data-label="Message">
                        <strong>{row.title}</strong>
                        <div className="csf-small csf-muted">{row.body}</div>
                      </td>
                      <td data-label="Destinataire">{row.member_nickname ?? 'Tous les abonnés'}</td>
                      <td data-label="État"><span className={state.variant}>{state.label}</span></td>
                      <td data-label="Dernière erreur">{row.last_error ?? '—'}</td>
                      <td data-label="Action">
                        {row.sent_at ? (
                          <span className="csf-small csf-muted">{formatStamp(row.sent_at)}</span>
                        ) : (
                          <ActionForm action={retryPushAction}>
                            <input type="hidden" name="id" value={row.id} />
                            <button type="submit" className="csf-btn csf-btn--ghost csf-btn--sm">Relancer</button>
                          </ActionForm>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
