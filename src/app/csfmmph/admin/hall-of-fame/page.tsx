import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { inductHallOfFameAction } from '../../actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { removeHallOfFameAction } from '@/app/csfmmph/actions';

export const metadata: Metadata = { title: 'Hall of Fame · Administration', robots: { index: false, follow: false } };

export default async function AdminHallOfFamePage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const [{ data: members }, { data: entries }] = await Promise.all([
    supabase.from('csf_members').select('*').eq('status', 'active').order('nickname'),
    supabase.from('csf_hall_of_fame').select('*, csf_members!csf_hall_of_fame_member_id_fkey(nickname, community_code)').order('inducted_at', { ascending: false }),
  ]);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Patrimoine</div>
            <h1 className="csf-h1">Hall of Fame</h1>
            <p className="csf-small csf-muted">Une intronisation doit rester exceptionnelle, justifiée et validée par la direction.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="hall-form">
        <SectionHead kicker="Intronisation" title="Ajouter une légende" />
        <ActionForm className="csf-card csf-form" action={inductHallOfFameAction}>
          <input type="hidden" name="redirectTo" value="/csfmmph/admin/hall-of-fame" />
          <div className="csf-field">
            <label className="csf-label" htmlFor="hofMember">Membre</label>
            <select className="csf-select" id="hofMember" name="memberId" required>
              {(members ?? []).map((member) => (
                <option key={member.id} value={member.id}>{member.nickname} · {member.community_code}</option>
              ))}
            </select>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="hofCategory">Catégorie</label>
              <input className="csf-input" id="hofCategory" name="category" defaultValue="Légende" maxLength={60} />
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="year">Année</label>
              <input className="csf-input" id="year" name="year" type="number" min={2020} max={2100} defaultValue={new Date().getFullYear()} />
            </div>
          </div>
          <div className="csf-field">
            <label className="csf-label" htmlFor="justification">Justification</label>
            <textarea className="csf-textarea" id="justification" name="justification" required maxLength={600} />
          </div>
          <button className="csf-btn csf-btn--gold" type="submit">Introniser</button>
        </ActionForm>
      </section>

      <section className="csf-section" data-csf-tour="admin-hall-list">
        <SectionHead kicker="Mémoire" title={`${entries?.length ?? 0} intronisé(s)`} />
        {!entries || entries.length === 0 ? (
          <Empty>Aucune intronisation.</Empty>
        ) : (
          <div className="csf-admin-list">
            {entries.map((entry) => {
              const member = entry.csf_members as { nickname?: string; community_code?: string } | null;
              return (
                <div key={entry.id} className="csf-admin-list__row">
                  <span>
                    <b>{member?.nickname ?? entry.member_id}</b>
                    <small>{entry.category} · {entry.induction_year} · {formatDate(entry.inducted_at)}</small>
                  </span>
                  <ActionForm
                    action={removeHallOfFameAction}
                    className="csf-admin-list__tools"
                    confirm={{
                      title: 'Retirer cette plaque ?',
                      details: [
                        { label: 'Membre', value: member?.nickname ?? entry.member_id },
                        { label: 'Distinction', value: entry.category },
                      ],
                      note: 'Le retrait est journalisé avec son motif.',
                      confirmLabel: 'Retirer',
                      tone: 'danger',
                    }}
                  >
                    <input type="hidden" name="id" value={entry.id} />
                    <input
                      name="reason"
                      placeholder="Motif du retrait"
                      required
                      minLength={3}
                      aria-label="Motif du retrait"
                    />
                    <button type="submit" className="csf-btn csf-btn--ghost csf-btn--sm">Retirer</button>
                  </ActionForm>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
