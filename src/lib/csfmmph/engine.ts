import type { FormatPlan, FormatPlanPhase } from './formats';
import { roundRobin, knockout } from './fixtures';
import type { FixtureDraft } from './types';

export type PhaseEntryInput = {
  participation_id: string;
  group_code?: string | null;
  seed?: number | null;
  entry_type?: 'direct' | 'qualified' | 'bye' | 'playoff' | 'replacement';
  source_phase_id?: string | null;
  source_position?: number | null;
  status?: 'active' | 'withdrawn' | 'disqualified';
};

export type PhaseFixtureDraft = FixtureDraft & {
  group_code: string | null;
  tie_key: string | null;
};

export const GROUP_CODES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function groupCode(index: number): string {
  return GROUP_CODES[index] ?? `G${index + 1}`;
}

export function assignGroupedEntries(ids: string[], groups: number): PhaseEntryInput[] {
  const count = Math.max(1, Math.floor(groups));
  const buckets: PhaseEntryInput[][] = Array.from({ length: count }, () => []);
  [...ids].sort().forEach((id, index) => {
    const row = Math.floor(index / count);
    const column = row % 2 === 0 ? index % count : count - 1 - (index % count);
    buckets[column].push({ participation_id: id, group_code: groupCode(column), seed: index + 1 });
  });
  return buckets.flat();
}

export function initialEntries(phase: FormatPlanPhase, ids: string[]): PhaseEntryInput[] {
  if (phase.type === 'group') return assignGroupedEntries(ids, Number(phase.groups ?? 2));
  return ids.map((id, index) => ({ participation_id: id, seed: index + 1 }));
}

function roundNumber(label: string): number {
  if (label === 'Finale') return 1;
  if (label === 'Demi-finales') return 2;
  if (label === 'Quarts de finale') return 3;
  if (label === 'Huitièmes de finale') return 4;
  if (label === 'Seizièmes de finale') return 5;
  return 6;
}

function withTieMetadata(fixtures: FixtureDraft[], twoLegged: boolean): PhaseFixtureDraft[] {
  const mapped: PhaseFixtureDraft[] = [];
  for (const fixture of fixtures) {
    const round = fixture.round_no ?? roundNumber(fixture.round_label);
    const bracketSlot = fixture.bracket_slot ?? null;
    const key = `R${round}-S${bracketSlot ?? mapped.length + 1}`;
    const first: PhaseFixtureDraft = {
      ...fixture,
      round_no: round,
      group_code: fixture.group_code ?? null,
      tie_key: key,
    };
    mapped.push(first);
    if (twoLegged) {
      mapped.push({
        ...fixture,
        round_no: round,
        group_code: fixture.group_code ?? null,
        tie_key: key,
        leg: 2,
        round_label: `${fixture.round_label} (retour)`,
        home_participation_id: fixture.away_participation_id,
        away_participation_id: fixture.home_participation_id,
      });
    }
  }
  return mapped;
}

export function buildPhaseFixtures(
  phase: FormatPlanPhase,
  entries: PhaseEntryInput[],
): PhaseFixtureDraft[] {
  const ids = entries
    .filter((entry) => entry.status !== 'withdrawn' && entry.status !== 'disqualified')
    .sort((a, b) => (a.seed ?? 9999) - (b.seed ?? 9999))
    .map((entry) => entry.participation_id);

  if (ids.length < 2) throw new Error('Au moins deux participants sont requis.');

  if (phase.type === 'league') {
    return roundRobin(ids, Boolean(phase.double_round), 'league', null)
      .map((fixture) => ({ ...fixture, group_code: null, tie_key: null }));
  }

  if (phase.type === 'group') {
    const byGroup = new Map<string, string[]>();
    for (const entry of entries) {
      const code = entry.group_code ?? groupCode(0);
      byGroup.set(code, [...(byGroup.get(code) ?? []), entry.participation_id]);
    }
    const fixtures: PhaseFixtureDraft[] = [];
    let offset = 0;
    for (const [code, groupIds] of [...byGroup.entries()].sort()) {
      if (groupIds.length < 2) throw new Error(`Le groupe ${code} doit contenir au moins deux participants.`);
      const groupFixtures = roundRobin(groupIds, Boolean(phase.double_round), 'group', `Groupe ${code}`, offset);
      offset += Math.max(groupIds.length - 1, 1) * (phase.double_round ? 2 : 1);
      fixtures.push(...groupFixtures.map((fixture) => ({
        ...fixture,
        group_code: code,
        tie_key: null,
      })));
    }
    return fixtures;
  }

  if (phase.type === 'placement') {
    if (ids.length < 2) return [];
    return withTieMetadata([{
      stage: 'placement',
      round_label: 'Match pour la 3e place',
      round_no: 1,
      matchday: null,
      group_name: null,
      bracket_slot: 1,
      leg: 1,
      home_participation_id: ids[0],
      away_participation_id: ids[1],
    }], Boolean(phase.two_legged));
  }

  const stage = phase.type === 'playoff' ? ('playoff' as const) : ('knockout' as const);
  const bracket: FixtureDraft[] = knockout(ids, phase.allow_byes !== false).map((fixture) => ({
    ...fixture,
    stage,
  }));
  if (phase.third_place && ids.length >= 4) {
    bracket.push({
      stage: 'placement',
      round_label: 'Match pour la 3e place',
      round_no: 1,
      matchday: null,
      group_name: null,
      bracket_slot: 4,
      leg: 1,
      home_participation_id: null,
      away_participation_id: null,
    });
  }
  return withTieMetadata(bracket, Boolean(phase.two_legged));
}

export type QualitativeRow = {
  participation_id: string;
  group_name: string | null;
  position: number;
  points: number;
};

export function qualifiedEntries(
  source: QualitativeRow[],
  target: FormatPlanPhase,
  qualifiersPerGroup = 2,
): PhaseEntryInput[] {
  const rows = [...source].sort((a, b) => {
    if ((a.group_name ?? '') !== (b.group_name ?? '')) return (a.group_name ?? '').localeCompare(b.group_name ?? '');
    return a.position - b.position;
  });
  const groups = [...new Set(rows.map((row) => row.group_name ?? 'Groupe'))].sort();
  const selected: QualitativeRow[] = [];
  for (const group of groups) {
    selected.push(...rows.filter((row) => (row.group_name ?? 'Groupe') === group).slice(0, qualifiersPerGroup));
  }
  const firsts = selected.filter((row) => row.position === 1);
  const rest = selected.filter((row) => row.position !== 1);
  const ordered = [...firsts, ...rest];

  if (target.type === 'group') {
    return assignGroupedEntries(ordered.map((row) => row.participation_id), Number(target.groups ?? 2))
      .map((entry, index) => ({
        ...entry,
        entry_type: 'qualified' as const,
        source_position: ordered[index]?.position ?? null,
      }));
  }
  return ordered.map((row, index) => ({
    participation_id: row.participation_id,
    seed: index + 1,
    entry_type: 'qualified' as const,
    source_position: row.position,
  }));
}

export function planPhaseByCode(plan: FormatPlan, code: string | null | undefined): FormatPlanPhase | null {
  if (!code) return null;
  return plan.phases.find((phase) => phase.code === code) ?? null;
}
