import { csfAdminClient } from './client';

/**
 * Trace un incident de rendu dans `csf_incidents`. La page d'incident n'expose
 * qu'un digest : c'est ici que le message réel est conservé. Ne lève jamais.
 */
export async function recordCsfIncident(
  scope: string,
  error: unknown,
  context?: Record<string, unknown>,
): Promise<void> {
  const admin = csfAdminClient();
  if (!admin) return;
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? (error.stack ?? null)?.slice(0, 4000) : null;
  try {
    await admin.from('csf_incidents').insert({
      scope,
      message: message.slice(0, 1000),
      stack,
      context: context ?? null,
    });
  } catch {
    // Un incident ne doit jamais en produire un autre.
  }
}
