import type { LegacyHonour } from '../../legacy-honours';
import {
  buildRegistry,
  filterRegistry,
  normalizeSearch,
  sortRegistry,
  type RegistryAward,
} from '../../palmares-registry';

const legacy = (overrides: Partial<LegacyHonour> = {}): LegacyHonour => ({
  id: 'h1',
  member_id: 'm1',
  championship_id: 'c1',
  titles_count: 1,
  period_label: null,
  note: null,
  trophy: { code: 'champion', name: 'Champion', category: 'title' },
  championship: { name: 'Coupe du Monde CSFMMPH', slug: 'coupe-du-monde-csfmmph', kind: 'special' },
  member: { nickname: 'Timayson', community_code: 'CSF-000011' },
  ...overrides,
});

const award = (overrides: Partial<RegistryAward> = {}): RegistryAward => ({
  id: 'a1',
  member_id: 'm1',
  awarded_at: '2026-06-01T00:00:00Z',
  trophy: { code: 'champion', name: 'Champion', category: 'title' },
  season: { label: '2026' },
  championship: { name: 'CSFMMPH Bundesliga', slug: 'csfmmph-bundesliga', kind: 'league' },
  member: { nickname: 'Timayson', community_code: 'CSF-000011', avatar_path: null },
  ...overrides,
});

describe('registre du palmarès', () => {
  it('réunit tous les championnats d’un player dans une seule entrée', () => {
    const registry = buildRegistry(
      [legacy({ titles_count: 2 })],
      [award({ id: 'a1' }), award({ id: 'a2', season: { label: '2025' } })],
    );
    expect(registry).toHaveLength(1);
    expect(registry[0].name).toBe('Timayson');
    expect(registry[0].titles).toBe(4);
    expect(registry[0].championships.map((entry) => entry.championship.slug)).toEqual([
      'coupe-du-monde-csfmmph',
      'csfmmph-bundesliga',
    ]);
  });

  it('sépare les players et cumule leurs distinctions', () => {
    const registry = buildRegistry(
      [legacy(), legacy({ id: 'h2', member_id: 'm2', member: { nickname: 'Derb03', community_code: 'CSF-000002' } })],
      [award({ id: 'a1', member_id: 'm2', member: { nickname: 'Derb03', community_code: 'CSF-000002' } })],
    );
    expect(registry).toHaveLength(2);
    const derb = registry.find((player) => player.name === 'Derb03');
    expect(derb?.titles).toBe(2);
    expect(derb?.honours).toBe(2);
    expect(registry[0].name).toBe('Derb03');
  });

  it('trie par nombre de titres puis par nom', () => {
    const players = buildRegistry(
      [
        legacy({ member_id: 'm1', titles_count: 3 }),
        legacy({ id: 'h2', member_id: 'm2', titles_count: 1, member: { nickname: 'Alpha', community_code: 'CSF-000002' } }),
      ],
      [],
    );
    expect(sortRegistry(players, 'titles-desc').map((player) => player.name)).toEqual(['Timayson', 'Alpha']);
    expect(sortRegistry(players, 'titles-asc').map((player) => player.name)).toEqual(['Alpha', 'Timayson']);
  });

  it('trie par ordre alphabétique et par date', () => {
    const players = buildRegistry(
      [
        legacy({ member_id: 'm1', member: { nickname: 'Zola', community_code: 'CSF-000003' } }),
        legacy({ id: 'h2', member_id: 'm2', member: { nickname: 'Amine', community_code: 'CSF-000004' } }),
      ],
      [award({ id: 'a9', member_id: 'm1', member: { nickname: 'Zola', community_code: 'CSF-000003' }, awarded_at: '2026-07-01T00:00:00Z' })],
    );
    expect(sortRegistry(players, 'name-asc').map((player) => player.name)).toEqual(['Amine', 'Zola']);
    expect(sortRegistry(players, 'name-desc').map((player) => player.name)).toEqual(['Zola', 'Amine']);
    expect(sortRegistry(players, 'recent')[0].name).toBe('Zola');
  });

  it('filtre sans tenir compte des accents ni de la casse', () => {
    const players = buildRegistry([legacy({ member: { nickname: 'Amíné', community_code: 'CSF-000004' } })], []);
    expect(filterRegistry(players, 'amine')).toHaveLength(1);
    expect(filterRegistry(players, 'CSF-000004')).toHaveLength(1);
    expect(filterRegistry(players, 'zzz')).toHaveLength(0);
    expect(filterRegistry(players, '   ')).toHaveLength(1);
    expect(normalizeSearch('  ÉLITE  ')).toBe('elite');
  });
});
