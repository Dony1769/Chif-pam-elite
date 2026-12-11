import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Empty, SectionHead, StatusBadge } from '@/components/csfmmph/ui';
import type { CsfChampionship, CsfQualification, CsfQualificationRule } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { saveQualificationRuleAction } from '../../competition-actions';

export const metadata: Metadata = { title: 'Qualifications' };

export default async function QualificationsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!session.isPrincipal) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const [{ data: championships }, { data: rules }, { data: qualifications }] = await Promise.all([
    supabase.from('csf_championships').select('*').order('name'),
    supabase.from('csf_championship_qualification_rules').select('*').order('priority'),
    supabase.from('csf_qualifications').select('*').order('created_at', { ascending: false }).limit(80),
  ]);
  const list = (championships ?? []) as CsfChampionship[];

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Qualifications</div>
            <h1 className="csf-h1">Passerelles entre compétitions</h1>
            <p className="csf-small csf-muted">Une position finale peut ouvrir une place directe ou un barrage dans une autre compétition.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Administration</Link>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="qualification-form">
        <SectionHead kicker="Nouvelle règle" title="Créer une qualification" />
        <form className="csf-card csf-form" action={saveQualificationRuleAction}>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="sourceChampionshipId">Compétition source</label>
              <select className="csf-select" id="sourceChampionshipId" name="sourceChampionshipId" required>
                {list.map((championship) => <option key={championship.id} value={championship.id}>{championship.name}</option>)}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="targetChampionshipId">Compétition cible</label>
              <select className="csf-select" id="targetChampionshipId" name="targetChampionshipId" required>
                {list.map((championship) => <option key={championship.id} value={championship.id}>{championship.name}</option>)}
              </select>
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field"><label className="csf-label">De la position</label><input className="csf-input" type="number" name="positionFrom" min={1} defaultValue={1} required /></div>
            <div className="csf-field"><label className="csf-label">À la position</label><input className="csf-input" type="number" name="positionTo" min={1} defaultValue={1} required /></div>
            <div className="csf-field">
              <label className="csf-label">Type</label>
              <select className="csf-select" name="qualificationType" defaultValue="direct">
                <option value="direct">Qualification directe</option>
                <option value="playoff">Barrage</option>
                <option value="other">Autre</option>
              </select>
            </div>
            <div className="csf-field"><label className="csf-label">Phase cible (code)</label><input className="csf-input" name="targetPhaseCode" placeholder="barrage" /></div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field"><label className="csf-label">Priorité</label><input className="csf-input" type="number" name="priority" defaultValue={100} /></div>
            <div className="csf-field"><label className="csf-label">Note</label><input className="csf-input" name="notes" maxLength={240} /></div>
          </div>
          <label className="csf-check"><input type="checkbox" name="active" defaultChecked /> Règle active</label>
          <button className="csf-btn csf-btn--gold" type="submit">Enregistrer la règle</button>
        </form>
      </section>

      <section className="csf-section" data-csf-tour="qualification-list">
        <SectionHead kicker="Règles" title={`${rules?.length ?? 0} règle(s)`} />
        {!rules || rules.length === 0 ? (
          <Empty>Aucune règle de qualification.</Empty>
        ) : (
          <div className="csf-grid">
            {(rules as CsfQualificationRule[]).map((rule) => (
              <div key={rule.id} className="csf-card">
                <div className="csf-card-head">
                  <span className="csf-card-title">{rule.qualification_type === 'playoff' ? 'Barrage' : rule.qualification_type === 'direct' ? 'Qualification directe' : 'Autre'}</span>
                  <StatusBadge status={rule.active ? 'active' : 'archived'} />
                </div>
                <p className="csf-card-text">Positions {rule.position_from} à {rule.position_to}</p>
                <div className="csf-card-foot">
                  <span className="csf-small csf-muted">{list.find((c) => c.id === rule.source_championship_id)?.name} → {list.find((c) => c.id === rule.target_championship_id)?.name}</span>
                  <span className="csf-small csf-gold">{rule.target_phase_code || 'Phase cible'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="csf-section">
        <SectionHead kicker="Historique" title="Qualifications générées" />
        {!qualifications || qualifications.length === 0 ? (
          <Empty>Les qualifications apparaîtront à la clôture des saisons.</Empty>
        ) : (
          <div className="csf-section">
            {(qualifications as CsfQualification[]).map((qualification) => (
              <div key={qualification.id} className="csf-card">
                <div className="csf-spread">
                  <span className="csf-card-title">Position {qualification.final_position}</span>
                  <StatusBadge status={qualification.status} />
                </div>
                <div className="csf-card-foot">
                  <span className="csf-small csf-muted">{qualification.qualification_type}</span>
                  <span className="csf-small csf-gold">{qualification.target_season_id ? 'Saison cible définie' : 'En attente de saison'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
