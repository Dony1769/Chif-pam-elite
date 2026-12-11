import { NextResponse } from 'next/server';
import type { CsfMember } from '@/lib/csfmmph/types';
import { csfPublicClient } from '@/server/csfmmph/client';
import { listRecords } from '@/server/csfmmph/data';

export async function GET() {
  const records = await listRecords();
  const db = csfPublicClient();
  const memberIds = Array.from(new Set(records.map((record) => record.holder_member_id).filter(Boolean) as string[]));
  const empty = '00000000-0000-0000-0000-000000000000';
  const { data: members } = db
    ? await db.from('csf_members').select('id, community_code, nickname, avatar_path').in('id', memberIds.length ? memberIds : [empty])
    : { data: [] as Pick<CsfMember, 'id' | 'community_code' | 'nickname' | 'avatar_path'>[] };
  const memberMap = new Map((members ?? []).map((member) => [member.id, member]));
  return NextResponse.json(
    {
      data: records.map((record) => ({
        ...record,
        holder: record.holder_member_id ? memberMap.get(record.holder_member_id) ?? null : null,
      })),
    },
    { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
  );
}
