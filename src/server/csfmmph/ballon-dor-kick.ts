import { after } from 'next/server';
import { runBallonDorAutomation } from './ballon-dor';

/**
 * Fait avancer le scrutin après la réponse HTTP : la clôture d'une saison ne
 * doit jamais échouer parce que le Ballon d'Or n'a pas pu s'ouvrir.
 */
export function scheduleBallonDorAutomation() {
  try {
    after(async () => {
      await runBallonDorAutomation().catch(() => undefined);
    });
  } catch {
    void runBallonDorAutomation().catch(() => undefined);
  }
}
