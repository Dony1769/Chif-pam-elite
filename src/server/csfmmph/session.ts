import { cache } from 'react';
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

/**
 * Session CSFMMPH d'une requête. Mémoïsée par requête : le layout, la page et
 * les actions appellent tous ce helper, et chaque appel coûte trois allers-retours
 * (auth, membre, délégations). Sans ce cache, un rendu en déclenchait des dizaines
 * et dépassait le temps limite de la fonction.
 *
 * Une coupure réseau de Supabase renvoie `null` plutôt que de faire tomber la page :
 * les routes publiques se rendent en anonyme, les routes privées renvoient vers la
 * connexion.
 */
export const getCsfSession = cache(async (): Promise<CsfSession | null> => {
  if (!csfEnvReady()) return null;
  const supabase = await csfServerClient();

  let authUser: { id: string; email?: string | null } | null = null;
  for (let attempt = 0; attempt < 2 && !authUser; attempt += 1) {
    try {
      const { data } = await supabase.auth.getUser();
      authUser = data.user ? { id: data.user.id, email: data.user.email } : null;
      break;
    } catch {
      // Deuxième essai sur une coupure transitoire, puis abandon silencieux.
    }
  }
  if (!authUser) return null;

  let member: unknown = null;
  let assignments: unknown = null;
  try {
    const memberResult = await supabase
      .from('csf_members')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();
    member = memberResult.data;
    if (!member) return null;

    const assignmentResult = await supabase
      .from('csf_admin_assignments')
      .select('*')
      .eq('member_id', authUser.id)
      .is('revoked_at', null);
    assignments = assignmentResult.data;
  } catch {
    return null;
  }

  const active = (assignments ?? []) as CsfAdminAssignment[];
  const isPrincipal = active.some((a) => a.role === 'principal');
  const isCouncil = active.some((a) => a.role === 'council');

  return {
    userId: authUser.id,
    email: authUser.email ?? null,
    member: member as CsfMember,
    assignments: active,
    isPrincipal,
    isCouncil,
    isStaff: isPrincipal || isCouncil,
    championshipIds: active.filter((a) => a.role === 'championship' && a.championship_id).map((a) => a.championship_id as string),
  };
});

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
