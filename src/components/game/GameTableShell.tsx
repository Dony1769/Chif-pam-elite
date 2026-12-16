'use client';

import React from 'react';
import { NeonGameShell } from '@/components/game/NeonGameShell';
import { GameTableDock } from '@/components/game/GameTableDock';

type Props = {
  children: React.ReactNode;
  game: string;
  title: string;
  accent?: 'emerald' | 'rose' | 'amber' | 'cyan' | 'violet';
  className?: string;
  floating?: boolean;
};

export function GameTableShell({ children, game, title, accent = 'emerald', className = '', floating = false }: Props) {
  return (
    <NeonGameShell accent={accent} className={className}>
      <GameTableDock game={game} title={title} floating={floating} />
      {children}
    </NeonGameShell>
  );
}
