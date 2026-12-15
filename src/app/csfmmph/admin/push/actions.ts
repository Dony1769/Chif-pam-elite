'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { runAction, stop } from '@/lib/csfmmph/action-result';
import { csfServerClient } from '@/server/csfmmph/client';
import { dispatchCsfPush, isPushConfigured } from '@/server/csfmmph/push';
import { getCsfSession } from '@/server/csfmmph/session';

const PAGE = '/csfmmph/admin/push';

function errorText(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return '';
}

function message(error: unknown, fallback: string) {
  const text = errorText(error).replace(/^CSFMMPH:\s*/i, '');
  if (/csf_push_forbidden/.test(text)) return 'Réservé aux ADM principaux.';
  if (/csf_push_row_missing/.test(text)) return 'Cette ligne n’existe plus dans la file.';
  if (/could not find (the )?function|function .* does not exist/i.test(text)) {
    return 'Base de données en retard : la migration CSFMMPH du service push n’est pas appliquée.';
  }
  return text || fallback;
}

async function principalClient() {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  return csfServerClient();
}

/** Vide la file tout de suite, sans attendre le cron quotidien. */
export async function dispatchPushAction() {
  return runAction(async () => {
    await principalClient();
    if (!isPushConfigured()) {
      stop(
        PAGE,
        'error',
        'Configuration incomplète : NEXT_PUBLIC_VAPID_PUBLIC_KEY ou VAPID_PRIVATE_KEY manque dans Vercel.',
      );
    }

    const report = await dispatchCsfPush();
    revalidatePath(PAGE);

    if (report.rows === 0) stop(PAGE, 'ok', 'File vide : rien à envoyer.');
    if (report.sent === 0 && report.failed === 0) {
      stop(PAGE, 'ok', 'Aucun abonné pour ces lignes : elles sont clôturées sans envoi.');
    }

    const parts = [
      `${report.sent} envoi(s)`,
      report.failed > 0 ? `${report.failed} échec(s)` : null,
      report.retrying > 0 ? `${report.retrying} ligne(s) gardée(s) en file` : null,
      report.removed > 0 ? `${report.removed} abonnement(s) mort(s) retiré(s)` : null,
    ].filter(Boolean);

    stop(PAGE, report.failed > 0 ? 'error' : 'ok', `Diffusion terminée : ${parts.join(', ')}.`);
  });
}

/** Remet une ligne en échec au début de la file. */
export async function retryPushAction(formData: FormData) {
  return runAction(async () => {
    const supabase = await principalClient();
    const id = Number(formData.get('id'));
    if (!Number.isInteger(id) || id <= 0) stop(PAGE, 'error', 'Ligne inconnue.');

    const { error } = await supabase.rpc('csf_push_retry', { p_id: id });
    if (error) stop(PAGE, 'error', message(error, 'Relance impossible.'));

    revalidatePath(PAGE);
    stop(PAGE, 'ok', 'Ligne remise en file : elle repartira au prochain envoi.');
  });
}
