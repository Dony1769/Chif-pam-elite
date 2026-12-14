import { createClient } from '@supabase/supabase-js';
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
  configured: boolean;
};

const MAX_ROWS = 200;
const MAX_ATTEMPTS = 5;
const SEND_CHUNK = 20;
const RETENTION_DAYS = 7;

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

function statusCodeOf(error: unknown) {
  return typeof error === 'object' && error !== null && 'statusCode' in error
    ? Number((error as { statusCode?: number }).statusCode)
    : 0;
}

export async function dispatchCsfPush(): Promise<PushDispatchReport> {
  const config = pushConfig();
  if (!config) {
    return { sent: 0, failed: 0, removed: 0, rows: 0, configured: false };
  }

  webpush.setVapidDetails(`mailto:${SUPPORT_EMAIL}`, config.publicKey, config.privateKey);

  const db = createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: pending, error } = await db
    .from('csf_push_outbox')
    .select('id, member_id, kind, title, body, url')
    .is('sent_at', null)
    .lt('attempts', MAX_ATTEMPTS)
    .order('id')
    .limit(MAX_ROWS);

  if (error || !pending || pending.length === 0) {
    await db
      .from('csf_push_outbox')
      .delete()
      .not('sent_at', 'is', null)
      .lt('sent_at', new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString());
    return { sent: 0, failed: 0, removed: 0, rows: 0, configured: true };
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

  let sent = 0;
  let failed = 0;
  const dead = new Set<string>();

  for (let index = 0; index < jobs.length; index += SEND_CHUNK) {
    const chunk = jobs.slice(index, index + SEND_CHUNK);
    await Promise.all(
      chunk.map(async ({ row, subscription }) => {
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
        } catch (error) {
          failed += 1;
          const status = statusCodeOf(error);
          if (status === 404 || status === 410) dead.add(subscription.id);
        }
      }),
    );
  }

  if (dead.size > 0) {
    await db.from('csf_push_subscriptions').delete().in('id', [...dead]);
  }

  await db
    .from('csf_push_outbox')
    .update({ sent_at: new Date().toISOString(), attempts: MAX_ATTEMPTS })
    .in('id', rows.map((row) => row.id));

  return { sent, failed, removed: dead.size, rows: rows.length, configured: true };
}
