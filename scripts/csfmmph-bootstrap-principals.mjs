/**
 * Provisionnement des deux ADM principaux CSFMMPH.
 *
 * À exécuter manuellement, hors navigateur, avec la clé service role :
 *
 *   NEXT_PUBLIC_SUPABASE_URL=... \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   CSF_PRINCIPAL_1_EMAIL=... CSF_PRINCIPAL_1_PASSWORD=... CSF_PRINCIPAL_1_NICKNAME=... \
 *   CSF_PRINCIPAL_2_EMAIL=... CSF_PRINCIPAL_2_PASSWORD=... CSF_PRINCIPAL_2_NICKNAME=... \
 *   node scripts/csfmmph-bootstrap-principals.mjs
 *
 * Le script refuse de rattacher un compte Auth existant qui ne possède pas déjà
 * un profil CSFMMPH : un compte ChifPam ne doit jamais devenir ADM CSFMMPH.
 */

import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error('NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis.');
  process.exit(1);
}

const principals = [1, 2]
  .map((index) => ({
    email: process.env[`CSF_PRINCIPAL_${index}_EMAIL`]?.trim().toLowerCase(),
    password: process.env[`CSF_PRINCIPAL_${index}_PASSWORD`],
    nickname: process.env[`CSF_PRINCIPAL_${index}_NICKNAME`]?.trim(),
    fullName: process.env[`CSF_PRINCIPAL_${index}_FULL_NAME`]?.trim() || null,
  }))
  .filter((principal) => principal.email);

if (principals.length === 0) {
  console.error('Aucun principal fourni (CSF_PRINCIPAL_1_EMAIL, CSF_PRINCIPAL_2_EMAIL).');
  process.exit(1);
}

for (const principal of principals) {
  if (!principal.password || !principal.nickname) {
    console.error(`Identifiants incomplets pour ${principal.email}.`);
    process.exit(1);
  }
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

async function findUserByEmail(email) {
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((user) => user.email?.toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 200) return null;
  }
  return null;
}

for (const principal of principals) {
  let user = await findUserByEmail(principal.email);
  const existed = Boolean(user);

  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: principal.email,
      password: principal.password,
      email_confirm: true,
      user_metadata: {
        app: 'csfmmph',
        nickname: principal.nickname,
        full_name: principal.fullName,
      },
    });
    if (error) throw error;
    user = data.user;
  }

  const { data: member, error: memberError } = await admin
    .from('csf_members')
    .select('id, nickname')
    .eq('id', user.id)
    .maybeSingle();
  if (memberError) throw memberError;

  if (!member) {
    if (existed) {
      throw new Error(
        `Le compte ${principal.email} existe déjà sans profil CSFMMPH. ` +
        'Refus de rattacher un compte d’une autre plateforme.',
      );
    }
    const { error } = await admin.from('csf_members').insert({
      id: user.id,
      nickname: principal.nickname,
      full_name: principal.fullName,
    });
    if (error) throw error;
  }

  const { data: role, error: roleError } = await admin
    .from('csf_admin_assignments')
    .select('id')
    .eq('member_id', user.id)
    .eq('role', 'principal')
    .is('revoked_at', null)
    .maybeSingle();
  if (roleError) throw roleError;

  if (!role) {
    const { error } = await admin.from('csf_admin_assignments').insert({
      member_id: user.id,
      role: 'principal',
      note: 'Bootstrap propriétaire / fondateur',
    });
    if (error) throw error;
  }

  console.log(`OK · ${principal.nickname} <${principal.email}> · ADM principal`);
}

console.log('Bootstrap CSFMMPH terminé. Aucun mot de passe n’a été journalisé.');
