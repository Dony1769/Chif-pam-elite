import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead } from '@/components/csfmmph/ui';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfPrincipal } from '@/server/csfmmph/session';
import { LEGACY_HONOUR_SELECT_WITH_MEMBER, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';
import { removeLegacyHonourAction, saveLegacyHonourAction } from '../../actions';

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
      .select(LEGACY_HONOUR_SELECT_WITH_MEMBER)
      .order('created_at', { ascending: false }),
  ]);

  const rows = (honours ?? []) as unknown as LegacyHonour[];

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

      <section className="csf-section" data-csf-tour="legacy-honour-form">
        <SectionHead kicker="Saisie" title="Ajouter ou corriger un titre" />
        <ActionForm
          className="csf-card csf-form"
          action={saveLegacyHonourAction}
          resetOnSuccess
          confirm={{
            title: 'Enregistrer ce titre historique ?',
            body: 'Le titre rejoint le palmarès public du player, à côté des trophées officiels. En mode « Ajouter », un titre déjà présent s’additionne (2 Coupes du Monde = ×2) au lieu de le remplacer.',
            details: [
              { label: 'Portée', value: 'titre antérieur à la plateforme' },
              { label: 'Visible sur', value: 'profil du player et page Palmarès' },
            ],
            confirmLabel: 'Enregistrer le titre',
            note: 'Le mode « Définir le total » corrige une saisie erronée ; la suppression reste possible dans la liste ci-dessous.',
          }}
        >
          <input type="hidden" name="redirectTo" value={RETURN_TO} />
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyMember">Player</label>
              <select className="csf-select" id="legacyMember" name="memberId" defaultValue={preselectedMember ?? ''} required>
                {(members ?? []).map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.nickname} · {member.community_code}{member.status === 'active' ? '' : ' (inactif)'}
                  </option>
                ))}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyChampionship">Championnat</label>
              <select className="csf-select" id="legacyChampionship" name="championshipId" required>
                {(championships ?? []).map((championship) => (
                  <option key={championship.id} value={championship.id}>{championship.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyTrophy">Distinction</label>
              <select className="csf-select" id="legacyTrophy" name="trophyCode" required>
                {(trophies ?? []).map((trophy) => (
                  <option key={trophy.code} value={trophy.code}>{trophy.name}</option>
                ))}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyCount">Nombre de titres</label>
              <input className="csf-input" id="legacyCount" name="titlesCount" type="number" min={1} max={99} defaultValue={1} required />
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyMode">Opération</label>
              <select className="csf-select" id="legacyMode" name="mode" defaultValue="add">
                <option value="add">Ajouter — s’additionne au total existant</option>
                <option value="set">Définir le total — corrige une saisie</option>
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyPeriod">Période (facultatif)</label>
              <input className="csf-input" id="legacyPeriod" name="periodLabel" maxLength={60} placeholder="2019-2022" />
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyNote">Note (facultatif)</label>
              <input className="csf-input" id="legacyNote" name="note" maxLength={160} placeholder="Édition fondatrice" />
            </div>
          </div>
          <button className="csf-btn csf-btn--gold" type="submit">Enregistrer le titre</button>
        </ActionForm>
      </section>

      <section className="csf-section" data-csf-tour="legacy-honour-list">
        <SectionHead kicker="Patrimoine" title={`${rows.length} titre(s) historique(s)`} />
        {rows.length === 0 ? (
          <Empty>Aucun titre historique saisi pour le moment.</Empty>
        ) : (
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Championnat</th>
                  <th>Distinction</th>
                  <th>Titres</th>
                  <th>Période</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((honour) => {
                  const member = honour.member;
                  const count = Number(honour.titles_count ?? 1);
                  return (
                    <tr key={honour.id}>
                      <td className="csf-cell-team">
                        <span className="csf-team-name">{member?.nickname ?? honour.member_id}</span>
                        <small className="csf-small csf-muted">{member?.community_code ?? ''}</small>
                      </td>
                      <td data-label="Championnat">{honour.championship?.name ?? '—'}</td>
                      <td data-label="Distinction">{honour.trophy?.name ?? '—'}</td>
                      <td data-label="Titres"><span className="csf-honours__count">×{count}</span></td>
                      <td data-label="Période">{honour.period_label ?? '—'}</td>
                      <td data-label="Action">
                        <div className="csf-actions">
                          <ActionForm
                            action={saveLegacyHonourAction}
                            className="csf-row"
                            confirm={{
                              title: 'Ajouter un titre supplémentaire ?',
                              body: `« ${honour.trophy?.name ?? 'Distinction'} » pour ${member?.nickname ?? 'ce player'} passe de ×${count} à ×${Math.min(99, count + 1)}. Le titre existant est conservé.`,
                              confirmLabel: 'Ajouter un titre',
                              note: 'Utilisez la saisie au-dessus pour en ajouter plusieurs à la fois.',
                            }}
                          >
                            <input type="hidden" name="memberId" value={honour.member_id} />
                            <input type="hidden" name="championshipId" value={honour.championship_id} />
                            <input type="hidden" name="trophyCode" value={honour.trophy?.code ?? ''} />
                            <input type="hidden" name="mode" value="add" />
                            <input type="hidden" name="titlesCount" value="1" />
                            <input type="hidden" name="redirectTo" value={RETURN_TO} />
                            <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">+1</button>
                          </ActionForm>
                          <ActionForm
                            action={removeLegacyHonourAction}
                            className="csf-row"
                            confirm={{
                              title: 'Supprimer ce titre ?',
                              body: `Le titre « ${honour.trophy?.name ?? 'distinction'} » de ${member?.nickname ?? 'ce player'} disparaît du palmarès public.`,
                              tone: 'danger',
                              confirmLabel: 'Supprimer',
                              note: 'Cette action est définitive : le titre devra être ressaisi.',
                            }}
                          >
                            <input type="hidden" name="honourId" value={honour.id} />
                            <input type="hidden" name="redirectTo" value={RETURN_TO} />
                            <button className="csf-btn csf-btn--danger csf-btn--sm" type="submit">Supprimer</button>
                          </ActionForm>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
