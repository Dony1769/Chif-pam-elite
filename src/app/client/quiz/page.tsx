import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import { QuizGame } from '@/components/chifpam/games/QuizGame';

export const metadata: Metadata = {
  title: 'Quiz Insights',
  description: 'Quiz serveur : cinq questions, quinze secondes, résultat validé côté serveur.',
};

export const dynamic = 'force-dynamic';

export default async function QuizPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');
  return <QuizGame />;
}
