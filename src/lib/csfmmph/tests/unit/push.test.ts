import { dispatchCsfPush, isPushConfigured, settleOutboxRow } from '@/server/csfmmph/push';

const VAPID_ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'] as const;

describe('diffusion des notifications CSFMMPH', () => {
  const saved = new Map<string, string | undefined>();

  beforeEach(() => {
    for (const key of VAPID_ENV) {
      saved.set(key, process.env[key]);
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of VAPID_ENV) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('ne tente aucun envoi quand la configuration VAPID manque', async () => {
    expect(isPushConfigured()).toBe(false);
    const report = await dispatchCsfPush();
    expect(report).toEqual({ sent: 0, failed: 0, removed: 0, rows: 0, retrying: 0, configured: false });
  });

  it('signale une configuration incomplète dès qu’une clé manque', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'public';
    expect(isPushConfigured()).toBe(false);
    process.env.VAPID_PRIVATE_KEY = 'private';
    expect(isPushConfigured()).toBe(true);
  });
});

describe('sort d’une ligne de file', () => {
  const delivered = { targets: 2, sent: 2, failed: 0, error: null };
  const nobody = { targets: 0, sent: 0, failed: 0, error: null };
  const refused = { targets: 2, sent: 1, failed: 1, error: 'Push service responded with 500' };

  it('clôture une ligne dont tous les appareils ont reçu la notification', () => {
    expect(settleOutboxRow({ id: 7, attempts: 0 }, delivered)).toEqual({
      id: 7,
      delivered: true,
      attempts: 0,
      last_error: null,
    });
  });

  it('clôture une ligne sans destinataire au lieu de la laisser tourner', () => {
    expect(settleOutboxRow({ id: 8, attempts: 0 }, nobody)).toEqual({
      id: 8,
      delivered: true,
      attempts: 0,
      last_error: null,
    });
  });

  it('garde en file une ligne partiellement refusée et retient l’erreur', () => {
    expect(settleOutboxRow({ id: 9, attempts: 1 }, refused)).toEqual({
      id: 9,
      delivered: false,
      attempts: 2,
      last_error: 'Push service responded with 500',
    });
  });

  it('plafonne les tentatives et garde une erreur lisible même sans message', () => {
    const settlement = settleOutboxRow({ id: 10, attempts: 4 }, { ...refused, error: null });
    expect(settlement.delivered).toBe(false);
    expect(settlement.attempts).toBe(5);
    expect(settlement.last_error).toBe('Échec d’envoi inconnu.');

    const capped = settleOutboxRow({ id: 11, attempts: 5 }, refused);
    expect(capped.attempts).toBe(5);
  });

  it('tronque une erreur verbeuse à 300 caractères', () => {
    const settlement = settleOutboxRow({ id: 12, attempts: 0 }, { ...refused, error: 'x'.repeat(900) });
    expect(settlement.last_error).toHaveLength(300);
  });
});
