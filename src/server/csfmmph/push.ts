import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { SUPPORT_EMAIL } from '@/lib/site';

/**
 * Envoi des notifications push CSFMMPH.
 *
 * La base ne fait qu'empiler des lignes dans `csf_push_outbox` ; c'est ici que
 * l'envoi réseau a lieu, avec la clé privée VAPID, qui ne quitte jamais le
 * serveur. Un abonnement mort (404/410) est supprimé au passage.
 */

type OutboxRow = {
  id: number;
  member_id: string | null;
  kind: string;
  title: string;
  body: string;
  url: string;
  attempts: number;
};

type SubscriptionRow = {
  id: string;
  member_id: string;
  subscription: webpush.PushSubscription;
};

export type PushDispatchReport = {
  sent: number;
  failed: number;
  removed: number;
  rows: number;
  /** Lignes gardées en file pour une nouvelle tentative. */
  retrying: number;
  configured: boolean;
};

/** Résultat d'une ligne de file : combien d'appareils visés, livrés, en échec. */
export type DeliveryTally = {
  targets: number;
  sent: number;
  failed: number;
  error: string | null;
};

/** Ce que la base doit retenir du sort d'une ligne. */
export type OutboxSettlement = {
  id: number;
  delivered: boolean;
  attempts: number;
  last_error: string | null;
};

const MAX_ROWS = 200;
/** Miroir de csf_push_max_attempts() (migration 20261229120000). */
const MAX_ATTEMPTS = 5;
const SEND_CHUNK = 20;
const RETENTION_DAYS = 7;
const ABANDON_RETENTION_DAYS = 30;

/**
 * Une ligne est livrée dès qu'aucun appareil n'échoue : soit tous les envois
 * ont abouti, soit plus personne n'est abonné (rien à livrer). Sinon elle
 * reste en file, avec une tentative de plus et la dernière erreur connue,
 * jusqu'à épuisement — l'administration peut alors la relancer.
 */
export function settleOutboxRow(
  row: { id: number; attempts: number },
  tally: DeliveryTally,
  maxAttempts = MAX_ATTEMPTS,
): OutboxSettlement {
  if (tally.targets === 0 || tally.failed === 0) {
    return { id: row.id, delivered: true, attempts: row.attempts, last_error: null };
  }
  const message = (tally.error ?? '').trim();
  return {
    id: row.id,
    delivered: false,
    attempts: Math.min(row.attempts + 1, maxAttempts),
    last_error: (message || 'Échec d’envoi inconnu.').slice(0, 300),
  };
}

function pushConfig() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!url || !serviceRoleKey || !publicKey || !privateKey) return null;
  return { url, serviceRoleKey, publicKey, privateKey };
}

export function isPushConfigured() {
  return pushConfig() !== null;
}

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/**
 * Contrôle de forme des clés VAPID. `web-push` refuse une clé publique qui ne
 * décode pas 65 octets (dont le préfixe 0x04) et une clé privée qui ne décode
 * pas 32 octets : un copier-coller avec guillemets ou retour à la ligne casse
 * l'envoi sans rien dire d'utile. On le dit ici, en clair.
 * La concordance des deux clés, elle, ne se vérifie qu'à l'envoi.
 */
export function vapidKeyProblem(publicKey: string, privateKey: string): string | null {
  const size = (value: string) => {
    const trimmed = value.trim();
    if (!BASE64URL.test(trimmed)) return -1;
    return Buffer.from(trimmed, 'base64url').length;
  };

  if (size(publicKey) !== 65) {
    return 'NEXT_PUBLIC_VAPID_PUBLIC_KEY n’est pas une clé publique VAPID valide (65 octets attendus).';
  }
  if (size(privateKey) !== 32) {
    return 'VAPID_PRIVATE_KEY n’est pas une clé privée VAPID valide (32 octets attendus).';
  }
  if (Buffer.from(publicKey.trim(), 'base64url')[0] !== 0x04) {
    return 'NEXT_PUBLIC_VAPID_PUBLIC_KEY n’est pas une clé publique VAPID (préfixe 0x04 attendu).';
  }
  return null;
}

/** Ce qui empêche l'envoi, en clair, ou `null` si la configuration est utilisable. */
export function pushConfigurationProblem(): string | null {
  const config = pushConfig();
  if (!config) {
    return 'Clés absentes : renseignez NEXT_PUBLIC_VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY dans Vercel.';
  }
  return vapidKeyProblem(config.publicKey, config.privateKey);
}

function statusCodeOf(error: unknown) {
  return typeof error === 'object' && error !== null && 'statusCode' in error
    ? Number((error as { statusCode?: number }).statusCode)
    : 0;
}

export async function dispatchCsfPush(): Promise<PushDispatchReport> {
  const config = pushConfig();
  if (!config) {
    return { sent: 0, failed: 0, removed: 0, rows: 0, retrying: 0, configured: false };
  }

  const problem = vapidKeyProblem(config.publicKey, config.privateKey);
  if (problem) throw new Error(problem);

  webpush.setVapidDetails(`mailto:${SUPPORT_EMAIL}`, config.publicKey, config.privateKey);

  const db = createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: pending, error } = await db
    .from('csf_push_outbox')
    .select('id, member_id, kind, title, body, url, attempts')
    .is('sent_at', null)
    .lt('attempts', MAX_ATTEMPTS)
    .order('id')
    .limit(MAX_ROWS);

  if (error || !pending || pending.length === 0) {
    await pruneOutbox(db);
    return { sent: 0, failed: 0, removed: 0, rows: 0, retrying: 0, configured: true };
  }

  const rows = pending as OutboxRow[];
  const isBroadcast = rows.some((row) => row.member_id === null);
  const memberIds = [...new Set(rows.map((row) => row.member_id).filter((id): id is string => Boolean(id)))];

  let subscriptions: SubscriptionRow[] = [];
  if (isBroadcast) {
    const { data } = await db.from('csf_push_subscriptions').select('id, member_id, subscription');
    subscriptions = (data ?? []) as SubscriptionRow[];
  } else if (memberIds.length > 0) {
    const { data } = await db
      .from('csf_push_subscriptions')
      .select('id, member_id, subscription')
      .in('member_id', memberIds);
    subscriptions = (data ?? []) as SubscriptionRow[];
  }

  const byMember = new Map<string, SubscriptionRow[]>();
  for (const subscription of subscriptions) {
    const list = byMember.get(subscription.member_id) ?? [];
    list.push(subscription);
    byMember.set(subscription.member_id, list);
  }

  const jobs: { row: OutboxRow; subscription: SubscriptionRow }[] = [];
  for (const row of rows) {
    const targets = row.member_id ? byMember.get(row.member_id) ?? [] : subscriptions;
    for (const subscription of targets) jobs.push({ row, subscription });
  }

  const tallies = new Map<number, DeliveryTally>(
    rows.map((row) => [row.id, { targets: 0, sent: 0, failed: 0, error: null }]),
  );
  for (const { row } of jobs) {
    const tally = tallies.get(row.id);
    if (tally) tally.targets += 1;
  }

  let sent = 0;
  let failed = 0;
  const dead = new Set<string>();

  for (let index = 0; index < jobs.length; index += SEND_CHUNK) {
    const chunk = jobs.slice(index, index + SEND_CHUNK);
    await Promise.all(
      chunk.map(async ({ row, subscription }) => {
        const tally = tallies.get(row.id);
        try {
          await webpush.sendNotification(
            subscription.subscription,
            JSON.stringify({
              source: 'csfmmph',
              title: row.title,
              body: row.body,
              url: row.url,
              tag: `csfmmph-${row.kind}`,
              icon: '/icons/csf-192.png',
              badge: '/icons/csf-96.png',
            }),
          );
          sent += 1;
          if (tally) tally.sent += 1;
        } catch (error) {
          failed += 1;
          const status = statusCodeOf(error);
          if (tally) {
            tally.failed += 1;
            tally.error ??= error instanceof Error ? error.message : `Erreur ${status || 'inconnue'}`;
          }
          if (status === 404 || status === 410) dead.add(subscription.id);
        }
      }),
    );
  }

  if (dead.size > 0) {
    await db.from('csf_push_subscriptions').delete().in('id', [...dead]);
  }

  const settlements = rows.map((row) => settleOutboxRow(row, tallies.get(row.id)!));
  const settled = await db.rpc('csf_push_settle', { p_rows: settlements });
  if (settled.error) {
    // Repli pendant la fenêtre de déploiement (migration pas encore appliquée) :
    // les lignes livrées sont au moins clôturées, donc renvoyées une seule fois.
    console.error('[csfmmph/push] règlement de la file impossible :', settled.error.message);
    const deliveredIds = settlements.filter((settlement) => settlement.delivered).map((settlement) => settlement.id);
    if (deliveredIds.length > 0) {
      await db.from('csf_push_outbox').update({ sent_at: new Date().toISOString() }).in('id', deliveredIds);
    }
  }

  await pruneOutbox(db);

  return {
    sent,
    failed,
    removed: dead.size,
    rows: rows.length,
    retrying: settlements.filter((settlement) => !settlement.delivered).length,
    configured: true,
  };
}

/** Les lignes livrées s'effacent au bout d'une semaine, les échecs définitifs au bout d'un mois. */
async function pruneOutbox(db: SupabaseClient) {
  const now = Date.now();
  await db
    .from('csf_push_outbox')
    .delete()
    .not('sent_at', 'is', null)
    .lt('sent_at', new Date(now - RETENTION_DAYS * 86_400_000).toISOString());
  await db
    .from('csf_push_outbox')
    .delete()
    .is('sent_at', null)
    .gte('attempts', MAX_ATTEMPTS)
    .lt('created_at', new Date(now - ABANDON_RETENTION_DAYS * 86_400_000).toISOString());
}
