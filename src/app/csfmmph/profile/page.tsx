import type { Metadata } from 'next';
import Link from 'next/link';
import { AvatarUploader } from '@/components/csfmmph/AvatarUploader';
import { GuideSettings } from '@/components/csfmmph/GuideSettings';
import { PushAlerts } from '@/components/csfmmph/PushAlerts';
import { CsfLogo, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { memberAccentStyle } from '@/lib/csfmmph/accent';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { changeNicknameAction, updateProfileAction } from '../actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Mon profil', robots: { index: false, follow: false, nocache: true } };

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfMember();
  const supabase = await csfServerClient();

  const [{ data: identityHistory }, { count: participations }, { count: awards }, { count: editionAwards }, { count: records }] = await Promise.all([
    supabase
      .from('csf_member_identity_history')
      .select('*')
      .eq('member_id', session.userId)
      .order('changed_at', { ascending: false })
      .limit(10),
    supabase.from('csf_participations').select('id', { count: 'exact', head: true }).eq('member_id', session.userId),
    supabase.from('csf_trophy_awards').select('id', { count: 'exact', head: true }).eq('member_id', session.userId),
    supabase.from('csf_edition_awards').select('id', { count: 'exact', head: true }).eq('member_id', session.userId),
    supabase.from('csf_records').select('id', { count: 'exact', head: true }).eq('holder_member_id', session.userId),
  ]);

  return (
    <>
      <section className="csf-console" data-spotlight style={memberAccentStyle(session.member.community_code)}>
        <span className="csf-profile__aura" aria-hidden />
        <div className="csf-console__main">
          <span className="csf-profile__avatar">
            <span className="csf-profile__halo" aria-hidden />
            <CsfLogo path={session.member.avatar_path} name={session.member.nickname} bucket={CSF_BUCKETS.avatars} size="xl" />
          </span>
          <div className="csf-profile__id">
            <div className="csf-kicker">Identité permanente</div>
            <h1 className="csf-console__name">{session.member.nickname}</h1>
            <div className="csf-profile__facts">
              <span className="csf-profile__code">{session.member.community_code}</span>
              <span>Membre depuis {formatDate(session.member.joined_at)}</span>
            </div>
            <div className="csf-console__actions">
              <Link href={`/csfmmph/players/${session.member.community_code}`} className="csf-btn csf-btn--gold csf-btn--sm">
                Voir mon profil public
              </Link>
              <Link href="#guide" className="csf-btn csf-btn--ghost csf-btn--sm">Guide de prise en main</Link>
            </div>
          </div>
        </div>
        <div className="csf-console__stats">
          <div className="csf-console__stat"><b data-count>{participations ?? 0}</b><span>Championnats</span></div>
          <div className="csf-console__stat"><b data-count>{(awards ?? 0) + (editionAwards ?? 0)}</b><span>Distinctions</span></div>
          <div className="csf-console__stat"><b data-count>{records ?? 0}</b><span>Records</span></div>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok === '1' ? 'Modifications enregistrées.' : ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <div className="csf-grid csf-grid--2">
        <section className="csf-section" data-csf-tour="profile-public">
          <SectionHead kicker="Profil" title="Informations publiques" />
          <ActionForm className="csf-card csf-form" action={updateProfileAction}>
            <AvatarUploader />
            <div className="csf-field">
              <label className="csf-label" htmlFor="fullName">Nom complet (facultatif)</label>
              <input className="csf-input" id="fullName" name="fullName" defaultValue={session.member.full_name ?? ''} maxLength={80} />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="bio">Biographie</label>
              <textarea className="csf-textarea" id="bio" name="bio" defaultValue={session.member.bio ?? ''} maxLength={600} />
            </div>
            <button className="csf-btn csf-btn--gold" type="submit">Enregistrer</button>
          </ActionForm>
        </section>

        <section className="csf-section">
          <SectionHead kicker="Identité" title="Changer de pseudonyme" />
          <ActionForm className="csf-card csf-form" action={changeNicknameAction}>
            <div className="csf-field">
              <label className="csf-label" htmlFor="nickname">Nouveau pseudonyme</label>
              <input className="csf-input" id="nickname" name="nickname" required minLength={3} maxLength={24} />
              <span className="csf-hint">L’ancien pseudonyme reste conservé dans l’historique d’identité.</span>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="reason">Justification</label>
              <textarea className="csf-textarea" id="reason" name="reason" required maxLength={300} />
            </div>
            <button className="csf-btn csf-btn--ghost" type="submit">Changer le pseudonyme</button>
          </ActionForm>

          <SectionHead kicker="Historique" title="Anciens pseudonymes" />
          {!identityHistory || identityHistory.length === 0 ? (
            <div className="csf-empty">Aucun changement de pseudonyme.</div>
          ) : (
            <ul className="csf-timeline">
              {identityHistory.map((entry) => (
                <li key={entry.id}>
                  <div className="csf-timeline-date">{formatDate(entry.changed_at)}</div>
                  <div className="csf-timeline-title">{entry.old_nickname} → {entry.new_nickname}</div>
                  {entry.reason ? <div className="csf-small csf-muted">{entry.reason}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="csf-section" id="alertes">
        <SectionHead kicker="Alertes" title="Notifications sur votre téléphone" />
        <div className="csf-card">
          <PushAlerts />
        </div>
      </section>

      <section className="csf-section" id="guide" data-csf-tour="profile-guide">
        <SectionHead kicker="Préférences" title="Guide de prise en main" />
        <GuideSettings />
      </section>
    </>
  );
}
