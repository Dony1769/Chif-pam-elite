import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Un fichier `'use server'` ne peut exporter que des fonctions asynchrones.
 * Next.js ne le signale qu'à l'appel : toutes les actions du fichier renvoient
 * alors 500 sans s'exécuter (constaté sur la saisie de résultat). Ce test
 * verrouille la règle à la compilation.
 */
const ROOT = join(process.cwd(), 'src');

const ALLOWED = /^export (async function|type|interface)\b|^export const (dynamic|revalidate|maxDuration|runtime|fetchCache|preferredRegion)\b/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('modules « use server »', () => {
  it('n’exportent que des fonctions asynchrones', () => {
    const offenders: string[] = [];
    for (const file of files(ROOT)) {
      const source = readFileSync(file, 'utf8');
      if (!/^['"]use server['"];?\s*$/m.test(source.split('\n').slice(0, 3).join('\n'))) continue;
      for (const line of source.split('\n')) {
        if (!line.startsWith('export ')) continue;
        if (ALLOWED.test(line)) continue;
        offenders.push(`${file.replace(ROOT, 'src')}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
