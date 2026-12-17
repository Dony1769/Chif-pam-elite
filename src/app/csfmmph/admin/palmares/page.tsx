import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionHead } from '@/components/csfmmph/ui';
import { LegacyHonoursAdmin } from '@/components/csfmmph/admin/LegacyHonoursAdmin';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { LEGACY_HONOUR_SELECT_WITH_MEMBER } from '@/lib/csfmmph/legacy-honours';
import type { AdminHonour } from '@/lib/csfmmph/legacy-honours-admin';

export const metadata: Metadata = { title: 'Palmarès historique · Administration', robots: { index: false, follow: false } };

const RETURN_TO = '/csfmmph/admin/palmares';

export default async function AdminLegacyHonoursPage({
  searchParams,
}: {
  searchParams: Promise<{ member?: string }>;
}) {
  const { member: preselectedMember } = await searchParams;
  await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const [{ data: members }, { data: championships }, { data: trophies }, { data: honours }] = await Promise.all([
    supabase.from('csf_members').select('id, nickname, community_code, status').order('nickname'),
    supabase.from('csf_championships').select('id, name, kind').order('name'),
    supabase.from('csf_trophies').select('code, name, category').order('name'),
    supabase
      .from('csf_legacy_honours')
      .select(`${LEGACY_HONOUR_SELECT_WITH_MEMBER}, created_at`)
      .order('created_at', { ascending: false }),
  ]);

  const rows = (honours ?? []) as unknown as AdminHonour[];

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Patrimoine</div>
            <h1 className="csf-h1">Palmarès historique</h1>
            <p className="csf-small csf-muted">
              Les titres gagnés avant la plateforme se rattachent au player et au championnat, sans saison.
              Ils apparaissent dans son profil, à côté des trophées officiels.
            </p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="legacy-honour-list">
        <SectionHead
          kicker="Patrimoine"
          title="Une fiche par player"
          action={
            <Link href="/csfmmph/trophies" className="csf-btn csf-btn--ghost csf-btn--sm">
              Voir le palmarès public
            </Link>
          }
        />
        <LegacyHonoursAdmin
          honours={rows}
          members={(members ?? []).map((member) => ({
            id: member.id,
            nickname: member.nickname,
            community_code: member.community_code,
            status: member.status,
          }))}
          championships={(championships ?? []).map((championship) => ({
            id: championship.id,
            name: championship.name,
          }))}
          trophies={(trophies ?? []).map((trophy) => ({ code: trophy.code, name: trophy.name }))}
          returnTo={RETURN_TO}
          preselectedMember={preselectedMember ?? null}
        />
      </section>
    </>
  );
}
