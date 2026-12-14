import { dispatchCsfPush, isPushConfigured } from '@/server/csfmmph/push';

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
    expect(report).toEqual({ sent: 0, failed: 0, removed: 0, rows: 0, configured: false });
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
