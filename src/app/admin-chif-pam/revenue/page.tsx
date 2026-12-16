import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/server-supabase';
import {
  RevenueConsole,
  type AdminUser,
  type FinanceCost,
  type FinanceCreator,
  type FinanceEvent,
  type FinanceSummary,
  type PendingEarning,
  type SourceRow,
} from '@/components/chifpam/admin/RevenueConsole';

export const metadata: Metadata = {
  title: 'Revenus & marge',
  description: 'Tableau de bord financier ChifPam : revenus, coûts, répartition et budget CP.',
};

export const dynamic = 'force-dynamic';

export default async function AdminRevenuePage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();
  if (profile?.role !== 'admin') redirect('/client/home');

  const [summaryResult, eventsResult, costsResult, creatorsResult, pendingResult, sourcesResult, usersResult] = await Promise.all([
    supabase.rpc('finance_summary'),
    supabase.rpc('finance_list_events', { p_limit: 50 }),
    supabase.rpc('finance_list_costs', { p_limit: 50 }),
    supabase.rpc('finance_list_creators'),
    supabase.rpc('finance_list_pending_earnings', { p_limit: 100 }),
    supabase.rpc('finance_revenue_by_source'),
    supabase.from('profiles').select('id, username, role').order('username').limit(200),
  ]);

  const summary = (summaryResult.data ?? {
    gross: 0,
    costs: 0,
    net: 0,
    creator_share: 0,
    user_share: 0,
    platform_share: 0,
    creator_pending: 0,
    cp_funded: 0,
    cp_spent: 0,
    cp_remaining: 0,
    events: 0,
    allocated_events: 0,
  }) as FinanceSummary;

  return (
    <RevenueConsole
      summary={summary}
      events={(eventsResult.data ?? []) as FinanceEvent[]}
      costs={(costsResult.data ?? []) as FinanceCost[]}
      creators={(creatorsResult.data ?? []) as FinanceCreator[]}
      pendingEarnings={(pendingResult.data ?? []) as PendingEarning[]}
      sources={(sourcesResult.data ?? []) as SourceRow[]}
      users={(usersResult.data ?? []) as AdminUser[]}
    />
  );
}
