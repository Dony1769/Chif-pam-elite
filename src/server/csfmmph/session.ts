import { redirect } from 'next/navigation';
import type { CsfAdminAssignment, CsfMember } from '@/lib/csfmmph/types';
import { csfEnvReady, csfServerClient } from './client';

export type CsfSession = {
  userId: string;
  email: string | null;
  member: CsfMember;
  assignments: CsfAdminAssignment[];
  isPrincipal: boolean;
  isCouncil: boolean;
  isStaff: boolean;
  championshipIds: string[];
};

export async function getCsfSession(): Promise<CsfSession | null> {
  if (!csfEnvReady()) return null;
  const supabase = await csfServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data: member } = await supabase
    .from('csf_members')
    .select('*')
    .eq('id', auth.user.id)
    .maybeSingle();
  if (!member) return null;

  const { data: assignments } = await supabase
    .from('csf_admin_assignments')
    .select('*')
    .eq('member_id', auth.user.id)
    .is('revoked_at', null);

  const active = (assignments ?? []) as CsfAdminAssignment[];
  const isPrincipal = active.some((a) => a.role === 'principal');
  const isCouncil = active.some((a) => a.role === 'council');

  return {
    userId: auth.user.id,
    email: auth.user.email ?? null,
    member: member as CsfMember,
    assignments: active,
    isPrincipal,
    isCouncil,
    isStaff: isPrincipal || isCouncil,
    championshipIds: active.filter((a) => a.role === 'championship' && a.championship_id).map((a) => a.championship_id as string),
  };
}

export async function requireCsfMember(): Promise<CsfSession> {
  const session = await getCsfSession();
  if (!session) redirect('/csfmmph/login');
  return session;
}

export async function requireCsfStaff(): Promise<CsfSession> {
  const session = await requireCsfMember();
  if (!session.isStaff) redirect('/csfmmph/dashboard?error=droits');
  return session;
}

export async function requireCsfPrincipal(): Promise<CsfSession> {
  const session = await requireCsfMember();
  if (!session.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  return session;
}

export function canManageChampionship(session: CsfSession, championshipId: string): boolean {
  return session.isPrincipal || session.championshipIds.includes(championshipId);
}
