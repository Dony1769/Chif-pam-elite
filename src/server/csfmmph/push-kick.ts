import { after } from 'next/server';
import { dispatchCsfPush } from './push';

/**
 * Envoie la file juste après la réponse HTTP : le formulaire n'attend pas le
 * réseau, et les abonnés reçoivent la notification dans la seconde.
 */
export function scheduleCsfPushDispatch() {
  try {
    after(async () => {
      await dispatchCsfPush().catch(() => undefined);
    });
  } catch {
    void dispatchCsfPush().catch(() => undefined);
  }
}
