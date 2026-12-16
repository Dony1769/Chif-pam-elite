import {
  Brain,
  Dices,
  Fingerprint,
  Grid3X3,
  Layers,
  Lock,
  Swords,
  Target,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { GameIcon } from '@/lib/chifpam/catalog';

const MAP: Record<GameIcon, LucideIcon> = {
  zap: Zap,
  layers: Layers,
  target: Target,
  grid: Grid3X3,
  fingerprint: Fingerprint,
  brain: Brain,
  lock: Lock,
  dices: Dices,
  swords: Swords,
  users: Users,
};

export function GameGlyph({ name, size = 34, strokeWidth = 1.7 }: { name: GameIcon; size?: number; strokeWidth?: number }) {
  const Icon = MAP[name] ?? Zap;
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}
