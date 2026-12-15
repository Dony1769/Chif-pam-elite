import {
  dispatchCsfPush,
  isPushConfigured,
  pushConfigurationProblem,
  settleOutboxRow,
  vapidKeyProblem,
} from '@/server/csfmmph/push';

const VAPID_ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'] as const;

/** Clés de forme valide (65 octets préfixés 0x04, 32 octets) : la paire n'a pas besoin d'être réelle. */
const publicKey = () => Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 7)]).toString('base64url');
const privateKey = () => Buffer.alloc(32, 3).toString('base64url');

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

  it('nomme la clé absente plutôt que « configuration incomplète »', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
    expect(pushConfigurationProblem()).toContain('NEXT_PUBLIC_VAPID_PUBLIC_KEY');
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = publicKey();
    expect(pushConfigurationProblem()).toContain('VAPID_PRIVATE_KEY');
    process.env.VAPID_PRIVATE_KEY = privateKey();
    expect(pushConfigurationProblem()).toBeNull();
  });

  it('refuse une clé mal collée au lieu de laisser web-push échouer à l’envoi', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = publicKey();
    process.env.VAPID_PRIVATE_KEY = '\"cle-avec-guillemets\"';
    expect(pushConfigurationProblem()).toContain('VAPID_PRIVATE_KEY');
    process.env.VAPID_PRIVATE_KEY = privateKey();
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = '\"clé-publique\"';
    expect(pushConfigurationProblem()).toContain('NEXT_PUBLIC_VAPID_PUBLIC_KEY');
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

describe('forme des clés VAPID', () => {
  it('accepte une paire de forme valide', () => {
    expect(vapidKeyProblem(publicKey(), privateKey())).toBeNull();
  });

  it('refuse une clé publique de mauvaise taille ou de mauvais préfixe', () => {
    expect(vapidKeyProblem(Buffer.alloc(64, 1).toString('base64url'), privateKey())).toContain('65 octets');
    const wrongPrefix = Buffer.concat([Buffer.from([0x05]), Buffer.alloc(64, 7)]).toString('base64url');
    expect(vapidKeyProblem(wrongPrefix, privateKey())).toContain('0x04');
  });

  it('refuse une clé privée de mauvaise taille ou hors base64url', () => {
    expect(vapidKeyProblem(publicKey(), Buffer.alloc(31, 3).toString('base64url'))).toContain('32 octets');
    expect(vapidKeyProblem(publicKey(), 'cle avec espaces')).toContain('32 octets');
  });
});
