import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CsfSession } from './session';

const BOOTSTRAP_NICKNAMES = new Map<string, string>([
  ['2677f39b41852713ec1acf3ec03c91f6d9269e13537f4c017bfebbf39b8e3476', 'HUIKLOM'],
  ['1bbee216983eeacc196d5e3f1975385f2508dce91130ed4a8f40e93be2364952', 'IN_GOD_I_BELIEVE'],
]);

function emailHash(email: string) {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export function bootstrapNicknameForEmail(email: string | null | undefined) {
  if (!email) return null;
  return BOOTSTRAP_NICKNAMES.get(emailHash(email)) ?? null;
}

export function isBootstrapEmail(email: string | null | undefined) {
  return Boolean(bootstrapNicknameForEmail(email));
}

export async function activePrincipalCount(admin: SupabaseClient) {
  const { count, error } = await admin
    .from('csf_admin_assignments')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'principal')
    .is('revoked_at', null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function audit(
  admin: SupabaseClient,
  actorId: string,
  action: string,
  entityId: string,
  after: Record<string, unknown>,
) {
  await admin.from('csf_audit_logs').insert({
    actor_id: actorId,
    actor_role: 'principal',
    action,
    entity_type: 'csf_admin_assignments',
    entity_id: entityId,
    after_value: after,
    reason: 'Activation initiale de la direction CSFMMPH.',
  });
}

export async function claimPrincipal(admin: SupabaseClient, session: CsfSession) {
  if (!isBootstrapEmail(session.email)) {
    throw new Error('Ce compte n’est pas autorisé à activer la direction.');
  }
  if (await activePrincipalCount(admin) > 0) {
    throw new Error('Un ADM principal est déjà activé.');
  }

  const { data: assignment, error } = await admin
    .from('csf_admin_assignments')
    .insert({
      member_id: session.member.id,
      role: 'principal',
      granted_by: null,
      note: 'Activation initiale du premier ADM principal.',
    })
    .select('id, member_id')
    .single();
  if (error) throw new Error(error.message);

  const { data: principals } = await admin
    .from('csf_admin_assignments')
    .select('id, member_id')
    .eq('role', 'principal')
    .is('revoked_at', null)
    .order('granted_at')
    .order('id');

  if ((principals ?? []).length > 1 && principals?.[0]?.member_id !== session.member.id) {
    await admin
      .from('csf_admin_assignments')
      .update({ revoked_at: new Date().toISOString(), revoked_by: session.member.id, note: 'Activation concurrente annulée.' })
      .eq('id', assignment.id);
    throw new Error('Un autre compte a activé la direction en premier.');
  }

  await audit(admin, session.member.id, 'admin.bootstrap', assignment.id, {
    member_id: session.member.id,
    role: 'principal',
  });
  return assignment.id as string;
}

type ProvisionInput = {
  email: string;
  nickname: string;
  password: string;
  fullName?: string | null;
};

async function findAuthUserByEmail(admin: SupabaseClient, email: string) {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    const user = data.users.find((item) => item.email?.toLowerCase() === target);
    if (user) return user;
    if (data.users.length < 1000) return null;
  }
  return null;
}

export async function provisionPrincipal(
  admin: SupabaseClient,
  actor: CsfSession,
  input: ProvisionInput,
) {
  if (!actor.isPrincipal) throw new Error('Réservé aux ADM principaux.');
  if (await activePrincipalCount(admin) >= 2) {
    throw new Error('Les deux ADM principaux sont déjà activés.');
  }

  const email = input.email.trim().toLowerCase();
  const nickname = input.nickname.trim();
  const expected = bootstrapNicknameForEmail(email);
  if (!expected || expected !== nickname.toUpperCase()) {
    throw new Error('Ce compte ne figure pas dans la liste fondatrice.');
  }
  if (input.password.length < 8 || input.password.length > 72) {
    throw new Error('Mot de passe : 8 à 72 caractères.');
  }

  const existing = await findAuthUserByEmail(admin, email);
  let userId = existing?.id ?? null;

  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, {
      password: input.password,
      email_confirm: true,
      user_metadata: {
        ...(existing.user_metadata ?? {}),
        app: 'csfmmph',
        nickname,
        full_name: input.fullName?.trim() || null,
      },
    });
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: input.password,
      email_confirm: true,
      user_metadata: { app: 'csfmmph', nickname, full_name: input.fullName?.trim() || null },
    });
    if (error) throw new Error(error.message);
    userId = data.user.id;
  }

  if (!userId) throw new Error('Compte introuvable après création.');

  const { data: member } = await admin
    .from('csf_members')
    .select('id, nickname')
    .eq('id', userId)
    .maybeSingle();
  if (!member) {
    const { error } = await admin.from('csf_members').insert({
      id: userId,
      nickname,
      full_name: input.fullName?.trim() || null,
    });
    if (error) throw new Error(error.message);
  }

  const { data: active } = await admin
    .from('csf_admin_assignments')
    .select('id')
    .eq('member_id', userId)
    .eq('role', 'principal')
    .is('revoked_at', null)
    .maybeSingle();
  if (active) return { assignmentId: active.id as string, memberId: userId };

  const { data: assignment, error } = await admin
    .from('csf_admin_assignments')
    .insert({
      member_id: userId,
      role: 'principal',
      granted_by: actor.member.id,
      note: 'Provisionnement initial du second ADM principal.',
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  await audit(admin, actor.member.id, 'admin.provision_principal', assignment.id, {
    member_id: userId,
    role: 'principal',
  });
  return { assignmentId: assignment.id as string, memberId: userId };
}
