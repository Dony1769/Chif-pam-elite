import {
  auditDayKey,
  auditDayLabel,
  filterAuditEntries,
  groupAuditByDay,
  type AuditEntry,
} from '../../audit-log';

function entry(overrides: Partial<AuditEntry> & { id: number; created_at: string }): AuditEntry {
  return {
    actor_id: null,
    actor_role: 'principal',
    action: 'set_participation_club',
    entity_type: 'csf_participations',
    entity_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    reason: null,
    before_value: null,
    after_value: null,
    ...overrides,
  };
}

describe('journal d’audit', () => {
  it('regroupe les entrées par journée, dans l’ordre reçu', () => {
    const rows = [
      entry({ id: 3, created_at: new Date(2026, 11, 15, 9, 0).toISOString() }),
      entry({ id: 2, created_at: new Date(2026, 11, 15, 8, 0).toISOString() }),
      entry({ id: 1, created_at: new Date(2026, 11, 14, 20, 0).toISOString() }),
    ];
    const groups = groupAuditByDay(rows);
    expect(groups.map((group) => group.key)).toEqual(['2026-12-15', '2026-12-14']);
    expect(groups[0].entries.map((item) => item.id)).toEqual([3, 2]);
  });

  it('nomme aujourd’hui, hier, puis la date longue', () => {
    const today = new Date(2026, 11, 15, 12, 0);
    expect(auditDayLabel(auditDayKey(today.toISOString()), today)).toBe('Aujourd’hui');
    expect(auditDayLabel('2026-12-14', today)).toBe('Hier');
    expect(auditDayLabel('2026-12-01', today)).toContain('2026');
    expect(auditDayLabel('2026-12-01', today)).toContain('décembre');
  });

  it('cherche sur l’auteur, l’action et la justification', () => {
    const rows = [
      entry({ id: 1, created_at: '2026-12-15T09:00:00.000Z', actor_id: 'm1' }),
      entry({
        id: 2,
        created_at: '2026-12-15T08:00:00.000Z',
        action: 'csf_correct_result_v2',
        reason: 'Score inversé',
      }),
    ];
    const actorNames = { m1: 'HUIKLOM' };
    expect(filterAuditEntries(rows, { query: 'huiklom', actorNames }).map((item) => item.id)).toEqual([1]);
    expect(filterAuditEntries(rows, { query: 'csf_correct' }).map((item) => item.id)).toEqual([2]);
    expect(filterAuditEntries(rows, { query: 'result' }).map((item) => item.id)).toEqual([2]);
    expect(filterAuditEntries(rows, { query: 'score inversé' }).map((item) => item.id)).toEqual([2]);
    expect(filterAuditEntries(rows, { query: '' })).toHaveLength(2);
  });
});
