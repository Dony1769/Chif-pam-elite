'use server';

import { runAction, stop } from '@/lib/csfmmph/action-result';
import { claimPrincipal, provisionPrincipal } from '@/server/csfmmph/bootstrap';
import { csfAdminClient } from '@/server/csfmmph/client';
import { requireCsfMember, requireCsfPrincipal } from '@/server/csfmmph/session';

function back(key: 'ok' | 'error', message: string): never {
  stop('/csfmmph/admin/bootstrap', key, message);
}

export async function claimBootstrapAction() {
  return runAction(async () => {
    const session = await requireCsfMember();
    const admin = csfAdminClient();
    if (!admin) back('error', 'Provisionnement non configuré.');
    try {
      await claimPrincipal(admin, session);
    } catch (error) {
      back('error', error instanceof Error ? error.message : 'Activation impossible.');
    }
    stop('/csfmmph/admin', 'ok', 'Second ADM principal activé.');
  });
}

export async function provisionBootstrapAction(formData: FormData) {
  return runAction(async () => {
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
  });
}
