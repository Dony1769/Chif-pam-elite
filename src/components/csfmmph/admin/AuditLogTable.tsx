'use client';

import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  auditDayLabel,
  filterAuditEntries,
  groupAuditByDay,
  type AuditEntry,
} from '@/lib/csfmmph/audit-log';

const time = (value: string) =>
  new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function AuditLogTable({
  entries,
  actorNames,
}: {
  entries: AuditEntry[];
  actorNames: Record<string, string>;
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => filterAuditEntries(entries, { query, actorNames }), [entries, query, actorNames]);
  const days = useMemo(() => groupAuditByDay(filtered), [filtered]);

  return (
    <div className="csf-audit" data-csf-tour="audit-table">
      <div className="csf-audit__bar" data-csf-tour="audit-search">
        <div className="csf-identity__search">
          <Search size={15} strokeWidth={2} aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un auteur, une action, un objet, une justification…"
            aria-label="Rechercher dans le journal"
          />
        </div>
        <p className="csf-hint csf-audit__count" aria-live="polite">
          {filtered.length === entries.length
            ? `${entries.length} événement(s), du plus récent au plus ancien`
            : `${filtered.length} sur ${entries.length} événement(s)`}
        </p>
      </div>

      {filtered.length === 0 ? (
        <p className="csf-hint csf-legacy__empty">
          {entries.length === 0 ? 'Aucun événement enregistré.' : 'Aucun événement ne correspond à cette recherche.'}
        </p>
      ) : (
        <div className="csf-table-wrap">
          <table className="csf-table csf-audit__table">
            <thead>
              <tr>
                <th scope="col">Heure</th>
                <th scope="col">Auteur</th>
                <th scope="col">Action</th>
                <th scope="col">Objet</th>
                <th scope="col">Justification</th>
              </tr>
            </thead>
            {days.map((day) => (
              <tbody key={day.key} className="csf-audit-day">
                <tr className="csf-audit-day__head">
                  <th scope="colgroup" colSpan={5}>
                    <span className="csf-audit-day__label">{auditDayLabel(day.key)}</span>
                    <span className="csf-audit-day__count">{day.entries.length}</span>
                  </th>
                </tr>
                {day.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="Heure">{time(entry.created_at)}</td>
                    <td data-label="Auteur">
                      {entry.actor_id ? actorNames[entry.actor_id] ?? entry.actor_role ?? 'Système' : entry.actor_role ?? 'Système'}
                    </td>
                    <td data-label="Action"><code className="csf-audit__action">{entry.action}</code></td>
                    <td data-label="Objet">
                      {entry.entity_type}
                      {entry.entity_id ? ` · ${String(entry.entity_id).slice(0, 8)}` : ''}
                    </td>
                    <td data-label="Justification">
                      {entry.reason ?? '—'}
                      {entry.before_value || entry.after_value ? (
                        <details className="csf-audit-detail">
                          <summary className="csf-small csf-gold">Détail</summary>
                          <pre>{JSON.stringify({ avant: entry.before_value, après: entry.after_value }, null, 2)}</pre>
                        </details>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  );
}
