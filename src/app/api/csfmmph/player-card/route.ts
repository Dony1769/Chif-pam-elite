import { playerCardResponse } from '@/components/csfmmph/PlayerCard';
import { loadPlayerCard } from '@/server/csfmmph/player-card';

export const runtime = 'nodejs';

/** Carte de légende d'un player en PNG, prête à partager ou à télécharger. */
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? '';
  if (!code.trim()) return new Response('Code joueur manquant.', { status: 400 });

  const data = await loadPlayerCard(code);
  if (!data) return new Response('Player introuvable.', { status: 404 });
  if (data.achievements.length === 0) {
    return new Response('Aucune réalisation à afficher pour l’instant.', { status: 404 });
  }

  const response = playerCardResponse(data);
  response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=120, stale-while-revalidate=600');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}
