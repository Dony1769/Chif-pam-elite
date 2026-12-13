'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { runAction, stop } from '@/lib/csfmmph/action-result';
import { specialDefinition } from '@/lib/csfmmph/specials';
import type { CsfChampionship } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { getCsfSession } from '@/server/csfmmph/session';
import { openSpecialEdition, openSupercupEdition, planFromInput } from '@/server/csfmmph/specials';

const PAGE = '/csfmmph/admin/specials';

function message(error: unknown, fallback: string) {
  const text = error instanceof Error ? error.message : '';
  const clean = text.replace(/^CSFMMPH:\s*/i, '');
  if (/could not find (the )?function|function .* does not exist/i.test(clean)) {
    return 'Base de données en retard : la migration CSFMMPH n’est pas appliquée.';
  }
  return clean || fallback;
}

async function principalClient() {
  const session = await getCsfSession();
  if (!session?.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  return csfServerClient();
}

async function championshipBySlug(slug: string) {
  const supabase = await principalClient();
  const { data } = await supabase.from('csf_championships').select('*').eq('slug', slug).maybeSingle();
  if (!data) stop(PAGE, 'error', 'Compétition absente : appliquez la migration des compétitions spéciales.');
  return { supabase, championship: data as CsfChampionship };
}

export async function openSpecialEditionAction(formData: FormData) {
  return runAction(async () => {
    const slug = String(formData.get('slug') ?? '');
    const definition = specialDefinition(slug);
    if (!definition) stop(PAGE, 'error', 'Compétition inconnue.');
    if (definition.automatic) stop(PAGE, 'error', 'La Supercoupe se génère automatiquement.');
    const { supabase, championship } = await championshipBySlug(slug);

    let built;
    try {
      built = planFromInput(definition, {
        teams: Number(formData.get('teams') ?? definition.capacity),
        groups: Number(formData.get('groups') ?? 2),
        qualifiersPerGroup: Number(formData.get('qualifiers') ?? 2),
        bestThirds: Number(formData.get('bestThirds') ?? 0),
        doubleRound: formData.get('doubleRound') !== null,
        thirdPlace: formData.get('thirdPlace') !== null,
        knockout: formData.get('knockout') !== null,
      });
    } catch (error) {
      stop(PAGE, 'error', message(error, 'Format invalide.'));
    }

    let seasonId: string;
    try {
      seasonId = await openSpecialEdition(supabase, championship, {
        plan: built.plan,
        capacity: built.capacity,
        label: String(formData.get('label') ?? ''),
      });
    } catch (error) {
      stop(PAGE, 'error', message(error, 'Ouverture impossible.'));
    }

    revalidatePath(PAGE);
    revalidatePath('/csfmmph/championships');
    revalidatePath('/csfmmph/competitions');
    stop(
      `/csfmmph/admin/championships/${championship.id}?season=${seasonId}`,
      'ok',
      `${definition.shortName} : édition ouverte aux inscriptions.`,
    );
  });
}

export async function generateSupercupAction() {
  return runAction(async () => {
    const supabase = await principalClient();
    let seasonId: string;
    try {
      seasonId = await openSupercupEdition(supabase);
    } catch (error) {
      stop(PAGE, 'error', message(error, 'Génération impossible.'));
    }
    const { data: championship } = await supabase
      .from('csf_championships')
      .select('id')
      .eq('slug', 'supercoupe-csfmmph')
      .maybeSingle();
    revalidatePath(PAGE);
    revalidatePath('/csfmmph/championships');
    stop(
      `/csfmmph/admin/championships/${championship?.id ?? ''}?season=${seasonId}`,
      'ok',
      'Supercoupe générée : groupes et calendrier en place.',
    );
  });
}
