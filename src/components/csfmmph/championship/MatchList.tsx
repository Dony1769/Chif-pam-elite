'use client';

import { useState } from 'react';
import type { ChampionshipMatch } from '@/lib/csfmmph/championship-view';
import { MatchLine } from './parts';
import { ResultDialog } from './ResultDialog';

export function MatchList({
  matches,
  canManage = false,
  seasonId = null,
  slug,
}: {
  matches: ChampionshipMatch[];
  canManage?: boolean;
  seasonId?: string | null;
  slug: string;
}) {
  const [editing, setEditing] = useState<ChampionshipMatch | null>(null);
  const editable = canManage && Boolean(seasonId);

  return (
    <>
      <div className="csf-ch-list">
        {matches.map((match) => (
          <MatchLine
            key={match.id}
            match={match}
            onEdit={editable ? () => setEditing(match) : undefined}
          />
        ))}
      </div>
      {editing && seasonId ? (
        <ResultDialog
          match={editing}
          seasonId={seasonId}
          slug={slug}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
