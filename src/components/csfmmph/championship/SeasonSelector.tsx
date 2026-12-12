'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { CsfSeason } from '@/lib/csfmmph/types';

const SEASON_STATUS: Record<string, string> = {
  draft: 'Préparation',
  registration: 'Inscriptions',
  scheduled: 'Programmée',
  running: 'En cours',
  ready_to_close: 'À clôturer',
  suspended: 'Suspendue',
  completed: 'Terminée',
  archived: 'Archivée',
};

export function SeasonSelector({
  slug,
  seasons,
  currentId,
  tab,
}: {
  slug: string;
  seasons: CsfSeason[];
  currentId: string | null;
  tab: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (seasons.length === 0) {
    return <span className="csf-ch-season csf-ch-season--empty">Aucune saison</span>;
  }

  const current = seasons.find((season) => season.id === currentId) ?? seasons[0];

  const change = (seasonId: string) => {
    const params = new URLSearchParams();
    params.set('season', seasonId);
    params.set('tab', tab);
    startTransition(() => {
      router.push(`/csfmmph/championships/${slug}?${params.toString()}`, { scroll: false });
    });
  };

  return (
    <label className={`csf-ch-season${pending ? ' is-pending' : ''}`}>
      <span className="csf-ch-season__label">Saison</span>
      <span className="csf-ch-season__control">
        <svg className="csf-ch-season__icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M8 3v4M16 3v4M3 11h18" />
        </svg>
        <select
          value={current?.id ?? ''}
          onChange={(event) => change(event.target.value)}
          aria-label="Changer de saison"
        >
          {seasons.map((season) => (
            <option key={season.id} value={season.id}>
              {season.label} · {SEASON_STATUS[season.status] ?? season.status}
            </option>
          ))}
        </select>
        <svg className="csf-ch-season__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </span>
    </label>
  );
}
