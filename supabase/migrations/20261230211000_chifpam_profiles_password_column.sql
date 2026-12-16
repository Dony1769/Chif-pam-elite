-- ChifPam Next — masque la colonne legacy profiles.password
-- Date: 2026-12-30
-- `profiles.password` est un vestige de l'ancienne authentification. Les comptes utilisent
-- Supabase Auth. On garde la colonne (aucune donnée détruite) mais on retire le droit SELECT.

BEGIN;

REVOKE SELECT ON public.profiles FROM anon, authenticated;

GRANT SELECT (
  id, phone, email, balance, locked_balance, created_at, is_banned, username, ban_reason,
  referral_code, referred_by, vip_status, vip_expiry, auto_renew, role, jetons_cp,
  is_star_subscriber, diamonds, xp, level, login_streak, last_login_date, last_reward_claim,
  email_verified, email_verification_last_sent_at, title, avatar_url, public_profile
) ON public.profiles TO anon, authenticated;

COMMIT;
