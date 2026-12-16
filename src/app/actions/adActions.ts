'use server';

import { createHash } from 'crypto';
import { headers } from 'next/headers';
import { supabaseServer } from '@/lib/server-supabase';

type ActionResult<T = Record<string, unknown>> = { ok: true; data: T } | { ok: false; message: string };

function digest(value: string) {
  const salt = process.env.AD_HASH_SALT || 'chifpam-ads-2026';
  return createHash('sha256').update(`${salt}:${value}`).digest('hex');
}

export async function startSponsoredVisitAction(campaignKey: string): Promise<ActionResult<{
  session_id: string;
  url: string | null;
  kind: string;
  reward_cp: number;
}>> {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: 'Session expirée. Reconnectez-vous.' };

  const requestHeaders = await headers();
  const forwarded = requestHeaders.get('x-forwarded-for') ?? requestHeaders.get('x-real-ip') ?? 'unknown';
  const ip = forwarded.split(',')[0]?.trim() || 'unknown';
  const ua = requestHeaders.get('user-agent') ?? 'unknown';

  const { data, error } = await supabase.rpc('ad_start_session', {
    p_campaign_key: campaignKey,
    p_ip_hash: digest(ip),
    p_ua_hash: digest(ua),
  });

  if (error) return { ok: false, message: error.message };
  return { ok: true, data: data as { session_id: string; url: string | null; kind: string; reward_cp: number } };
}

export async function markSponsoredReturnAction(sessionId: string): Promise<ActionResult<{ status: string; duration_seconds: number }>> {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: 'Session expirée.' };

  const { data, error } = await supabase.rpc('ad_mark_return', { p_session_id: sessionId });
  if (error) return { ok: false, message: error.message };
  return { ok: true, data: data as { status: string; duration_seconds: number } };
}

export async function saveAdConsentAction(popunder: boolean, personalized: boolean): Promise<ActionResult<{
  popunder: boolean;
  personalized: boolean;
}>> {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: 'Session expirée.' };

  const { data, error } = await supabase.rpc('ad_set_consent', {
    p_popunder: popunder,
    p_personalized: personalized,
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true, data: data as { popunder: boolean; personalized: boolean } };
}

export async function claimMissionAction(missionId: string, choice: number): Promise<ActionResult<{
  correct: boolean;
  reward_cp: number;
  balance: number;
  message: string;
}>> {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: 'Session expirée.' };

  const { data, error } = await supabase.rpc('sponsor_claim_mission', {
    p_mission_id: missionId,
    p_choice: choice,
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true, data: data as { correct: boolean; reward_cp: number; balance: number; message: string } };
}
