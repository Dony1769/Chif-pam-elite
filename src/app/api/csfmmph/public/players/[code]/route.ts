import { NextResponse } from 'next/server';
import { csfPublicClient } from '@/server/csfmmph/client';
import { getMemberByCode } from '@/server/csfmmph/data';

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const member = await getMemberByCode(code);
  if (!member) {
    return NextResponse.json({ error: 'Player introuvable.' }, { status: 404 });
  }

  const db = csfPublicClient();
  if (!db) {
    return NextResponse.json({ error: 'Plateforme non configurée.' }, { status: 503 });
  }

  const [{ data: participations }, { data: awards }, { data: honours }, { data: records }] = await Promise.all([
    db.from('csf_participations')
      .select('id, season_id, display_name, logo_asset_id, status, joined_at, csf_seasons!csf_participations_season_id_fkey(label, status, championship_id)')
      .eq('member_id', member.id)
      .order('joined_at', { ascending: false }),
    db.from('csf_trophy_awards')
      .select('id, awarded_at, note, csf_trophies(name, category), csf_seasons(label)')
      .eq('member_id', member.id)
      .order('awarded_at', { ascending: false }),
    db.from('csf_legacy_honours')
      .select('id, titles_count, period_label, note, csf_trophies(code, name, category), csf_championships(name, slug)')
      .eq('member_id', member.id)
      .order('created_at', { ascending: true }),
    db.from('csf_records')
      .select('code, label, value, unit, season_id, match_id, computed_at')
      .eq('holder_member_id', member.id),
  ]);

  return NextResponse.json(
    { data: { member, participations: participations ?? [], awards: awards ?? [], honours: honours ?? [], records: records ?? [] } },
    { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
  );
}
