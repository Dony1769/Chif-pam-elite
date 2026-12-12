import type { Metadata } from 'next';
import CsfNotFound from '../not-found';

export const metadata: Metadata = {
  title: 'Championnat introuvable',
  robots: { index: false, follow: false },
};

export default function ChampionshipNotFoundPage() {
  return <CsfNotFound />;
}
