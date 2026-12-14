import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import type { CsfChampionship } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { grantRoleAction, revokeRoleAction } from '../../actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = { title: 'Administrateurs · Administration', robots: { index: false, follow: false } };

const ROLE_LABEL: Record<string, string> = {
  principal: 'ADM principal',
  council: 'ADM du conseil',
  championship: 'ADM de championnat',
};

export default async function AdminAdminsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfPrincipal();
  const supabase = await csfServerClient();
  const [{ data: members }, { data: championships }, { data: assignments }, { data: history }] = await Promise.all([
    supabase.from('csf_members').select('*').eq('status', 'active').order('nickname'),
    supabase.from('csf_championships').select('*').order('name'),
    supabase.from('csf_admin_assignments').select('*, csf_members!csf_admin_assignments_member_id_fkey(nickname, community_code)').is('revoked_at', null).order('granted_at', { ascending: false }),
    supabase.from('csf_admin_assignments').select('*, csf_members!csf_admin_assignments_member_id_fkey(nickname, community_code)').not('revoked_at', 'is', null).order('revoked_at', { ascending: false }).limit(30),
  ]);
  const championshipList = (championships ?? []) as CsfChampionship[];
  const activePrincipals = (assignments ?? []).filter((assignment) => assignment.role === 'principal').length;

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Conseil</div>
            <h1 className="csf-h1">Administrateurs</h1>
            <p className="csf-small csf-muted">Nommez les rôles, limitez les périmètres et conservez chaque révocation.</p>
          </div>
          <div className="csf-row">
            {activePrincipals < 2 ? <Link href="/csfmmph/admin/bootstrap" className="csf-btn csf-btn--gold csf-btn--sm">Activer le 2e ADM principal</Link> : null}
            <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
          </div>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="admin-grant">
        <SectionHead kicker="Nomination" title="Ajouter un accès" />
        <ActionForm className="csf-card csf-form" action={grantRoleAction}>
          <input type="hidden" name="redirectTo" value="/csfmmph/admin/admins" />
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="memberId">Membre</label>
              <select className="csf-select" id="memberId" name="memberId" required>
                {(members ?? []).map((member) => (
                  <option key={member.id} value={member.id}>{member.nickname} · {member.community_code}</option>
                ))}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="role">Rôle</label>
              <select className="csf-select" id="role" name="role" defaultValue="council">
                <option value="council">ADM du conseil</option>
                <option value="championship">ADM de championnat</option>
                {activePrincipals < 2 ? <option value="principal">ADM principal</option> : null}
              </select>
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="championshipIdRole">Championnat (si ADM de championnat)</label>
              <select className="csf-select" id="championshipIdRole" name="championshipId">
                <option value="">—</option>
                {championshipList.map((championship) => (
                  <option key={championship.id} value={championship.id}>{championship.name}</option>
                ))}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="note">Note</label>
              <input className="csf-input" id="note" name="note" maxLength={200} />
            </div>
          </div>
          <button className="csf-btn csf-btn--gold" type="submit">Nommer</button>
        </ActionForm>
      </section>

      <section className="csf-section" data-csf-tour="admin-assignments">
        <SectionHead kicker="Actifs" title={`${assignments?.length ?? 0} rôle(s)`} />
        {!assignments || assignments.length === 0 ? (
          <Empty>Aucune nomination active.</Empty>
        ) : (
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr>
                  <th scope="col">Membre</th>
                  <th scope="col">Rôle</th>
                  <th scope="col">Périmètre</th>
                  <th scope="col">Nommé le</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((assignment) => {
                  const member = assignment.csf_members as { nickname?: string; community_code?: string } | null;
                  const championship = championshipList.find((item) => item.id === assignment.championship_id);
                  const isSelfPrincipal = assignment.role === 'principal' && assignment.member_id === session.member.id;
                  return (
                    <tr key={assignment.id}>
                      <td className="csf-cell-team">
                        <span className="csf-team-name">{member?.nickname ?? assignment.member_id}</span>
                        <small className="csf-small csf-muted">{member?.community_code ?? ''}</small>
                      </td>
                      <td data-label="Rôle">{ROLE_LABEL[assignment.role] ?? assignment.role}</td>
                      <td data-label="Périmètre">{championship?.name ?? 'Global'}</td>
                      <td data-label="Nommé le">{formatDate(assignment.granted_at)}</td>
                      <td data-label="Action">
                        {isSelfPrincipal ? (
                          <span className="csf-self-role">
                            <span className="csf-badge csf-badge--gold">Votre rôle</span>
                            <small className="csf-small csf-muted">Un autre ADM principal doit le révoquer.</small>
                          </span>
                        ) : (
                          <ActionForm
                            action={revokeRoleAction}
                            className="csf-row"
                            confirm={{
                              title: 'Révoquer ce rôle ?',
                              body: `${member?.nickname ?? 'Ce membre'} perd immédiatement ses droits sur ${championship?.name ?? 'l’ensemble de la plateforme'}.`,
                              tone: 'danger',
                              confirmLabel: 'Révoquer',
                              note: 'Le rôle pourra être réattribué plus tard depuis cette même page.',
                            }}
                          >
                            <input type="hidden" name="assignmentId" value={assignment.id} />
                            <input type="hidden" name="redirectTo" value="/csfmmph/admin/admins" />
                            <input type="hidden" name="reason" value="Révocation administrative" />
                            <button className="csf-btn csf-btn--danger csf-btn--sm" type="submit">Révoquer</button>
                          </ActionForm>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {history && history.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Historique" title="Dernières révocations" />
          <ul className="csf-timeline csf-timeline--compact">
            {history.map((assignment) => {
              const member = assignment.csf_members as { nickname?: string } | null;
              return (
                <li key={assignment.id}>
                  <div className="csf-timeline-date">{formatDate(assignment.revoked_at)}</div>
                  <div className="csf-timeline-title">{member?.nickname ?? assignment.member_id} · {ROLE_LABEL[assignment.role] ?? assignment.role}</div>
                  {assignment.note ? <div className="csf-small csf-muted">{assignment.note}</div> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
