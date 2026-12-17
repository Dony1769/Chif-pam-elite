import { normalizeSearch } from './palmares-registry';

/**
 * Journal d'audit côté administration : les entrées sont lues du plus récent au
 * plus ancien et regroupées par journée. Un tableau plat de 200 lignes obligeait
 * à défiler sans repère pour retrouver une opération.
 */

export type AuditEntry = {
  id: number | string;
  created_at: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  reason: string | null;
  before_value: unknown;
  after_value: unknown;
};

export type AuditDayGroup = { key: string; entries: AuditEntry[] };

const pad = (value: number) => String(value).padStart(2, '0');

/** Journée locale de l'événement, au format `AAAA-MM-JJ`. */
export function auditDayKey(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** « Aujourd’hui », « Hier », puis la date longue : le repère de lecture du journal. */
export function auditDayLabel(key: string, today: Date = new Date()): string {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) return key;
  const date = new Date(year, month - 1, day);
  const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  if (key === todayKey) return 'Aujourd’hui';
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
  if (key === yesterdayKey) return 'Hier';
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function groupAuditByDay(entries: AuditEntry[]): AuditDayGroup[] {
  const groups: AuditDayGroup[] = [];
  for (const entry of entries) {
    const key = auditDayKey(entry.created_at);
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.entries.push(entry);
      continue;
    }
    groups.push({ key, entries: [entry] });
  }
  return groups;
}

export type AuditFilter = { query?: string; actorNames?: Record<string, string> };

/** Recherche sur l'auteur, le rôle, l'action, l'objet et la justification. */
export function filterAuditEntries(entries: AuditEntry[], options: AuditFilter = {}): AuditEntry[] {
  const term = normalizeSearch(options.query ?? '');
  if (!term) return entries;
  const names = options.actorNames ?? {};
  return entries.filter((entry) => {
    const haystack = [
      entry.actor_id ? names[entry.actor_id] ?? '' : '',
      entry.actor_role ?? '',
      entry.action,
      entry.entity_type,
      entry.entity_id ?? '',
      entry.reason ?? '',
    ];
    return haystack.some((value) => normalizeSearch(value).includes(term));
  });
}
