export type CsfActionResult = {
  ok: boolean;
  message: string;
  path?: string;
};

/**
 * Erreur de contrôle portant le résultat à renvoyer au formulaire.
 * Elle n'est jamais affichée : `runAction` la convertit en résultat.
 */
export class CsfActionStop extends Error {
  readonly result: CsfActionResult;

  constructor(result: CsfActionResult) {
    super(result.message);
    this.name = 'CsfActionStop';
    this.result = result;
  }
}

export function stop(path: string, key: 'ok' | 'error', message?: string): never {
  throw new CsfActionStop({
    ok: key === 'ok',
    message: message || (key === 'ok' ? 'Opération enregistrée.' : 'Opération impossible.'),
    path,
  });
}

/**
 * Exécute une action de formulaire et renvoie son résultat au lieu de
 * rediriger : la page courante est rafraîchie sur place, sans rechargement.
 */
export async function runAction(handler: () => Promise<void>): Promise<CsfActionResult> {
  try {
    await handler();
    return { ok: true, message: 'Opération enregistrée.' };
  } catch (error) {
    if (error instanceof CsfActionStop) return error.result;
    throw error;
  }
}
