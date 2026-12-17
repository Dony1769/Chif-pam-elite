import { timingSafeEqual } from 'node:crypto';

/**
 * Jetons acceptés par `/api/csfmmph/push/dispatch`. Toute valeur configurée
 * compte : un `PUSH_API_TOKEN` ajouté plus tard ne doit jamais éclipser le
 * `CRON_SECRET` que Vercel Cron envoie, sinon la relève quotidienne tombe en 401.
 */
export function pushDispatchTokens(env: NodeJS.ProcessEnv = process.env): string[] {
  return [env.PUSH_API_TOKEN, env.CRON_SECRET]
    .map((value) => value?.trim() ?? '')
    .filter((value) => value.length > 0);
}

export function pushTokenFromHeader(header: string | null): string {
  const value = header?.trim() ?? '';
  return value.startsWith('Bearer ') ? value.slice('Bearer '.length).trim() : value;
}

export function pushTokenMatches(provided: string | null, tokens: string[]): boolean {
  if (!provided || tokens.length === 0) return false;
  const left = Buffer.from(provided);
  return tokens.some((token) => {
    const right = Buffer.from(token);
    return left.length === right.length && timingSafeEqual(left, right);
  });
}

/** Noms des variables qui protègent la route, pour l'affichage administratif. */
export function pushAuthorizationLabel(env: NodeJS.ProcessEnv = process.env): string | null {
  const names = [env.PUSH_API_TOKEN ? 'PUSH_API_TOKEN' : null, env.CRON_SECRET ? 'CRON_SECRET' : null].filter(
    (name): name is string => Boolean(name),
  );
  return names.length > 0 ? names.join(' et ') : null;
}
