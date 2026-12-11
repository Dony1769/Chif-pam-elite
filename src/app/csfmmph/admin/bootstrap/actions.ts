'use server';

import { redirect } from 'next/navigation';
import { claimPrincipal, provisionPrincipal } from '@/server/csfmmph/bootstrap';
import { csfAdminClient } from '@/server/csfmmph/client';
import { requireCsfMember, requireCsfPrincipal } from '@/server/csfmmph/session';

function back(key: 'ok' | 'error', message: string): never {
  redirect(`/csfmmph/admin/bootstrap?${key}=${encodeURIComponent(message)}`);
}

export async function claimBootstrapAction() {
  const session = await requireCsfMember();
  const admin = csfAdminClient();
  if (!admin) back('error', 'Provisionnement non configuré.');
  try {
    await claimPrincipal(admin, session);
  } catch (error) {
    back('error', error instanceof Error ? error.message : 'Activation impossible.');
  }
  redirect('/csfmmph/admin');
}

export async function provisionBootstrapAction(formData: FormData) {
  const session = await requireCsfPrincipal();
  const admin = csfAdminClient();
  if (!admin) back('error', 'Provisionnement non configuré.');
  try {
    await provisionPrincipal(admin, session, {
      email: String(formData.get('email') ?? ''),
      nickname: String(formData.get('nickname') ?? ''),
      password: String(formData.get('password') ?? ''),
      fullName: String(formData.get('fullName') ?? '') || null,
    });
  } catch (error) {
    back('error', error instanceof Error ? error.message : 'Provisionnement impossible.');
  }
  back('ok', 'Second ADM principal activé.');
}
