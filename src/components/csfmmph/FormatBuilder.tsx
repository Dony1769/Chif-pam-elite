'use client';

import { useMemo, useState } from 'react';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import type { CsfActionResult } from '@/lib/csfmmph/action-result';
import { DEFAULT_PLAN, validateFormatPlan, type FormatPlan, type FormatPlanPhase, type PlanPhaseType } from '@/lib/csfmmph/formats';

type Props = {
  action: (formData: FormData) => Promise<CsfActionResult>;
};

const TYPE_LABELS: Record<PlanPhaseType, string> = {
  league: 'Championnat',
  group: 'Phase de groupes',
  knockout: 'Élimination directe',
  playoff: 'Barrages',
  placement: 'Match de classement',
};

function newPhase(type: PlanPhaseType = 'knockout'): FormatPlanPhase {
  return {
    code: `phase_${Date.now()}`,
    name: TYPE_LABELS[type],
    type,
    allow_byes: type === 'knockout',
    penalties: true,
    third_place: false,
    two_legged: false,
    groups: type === 'group' ? 2 : undefined,
    qualifiers_per_group: type === 'group' ? 2 : undefined,
  };
}

export function FormatBuilder({ action }: Props) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [pointsWin, setPointsWin] = useState(3);
  const [pointsDraw, setPointsDraw] = useState(1);
  const [pointsLoss, setPointsLoss] = useState(0);
  const [phases, setPhases] = useState<FormatPlanPhase[]>(DEFAULT_PLAN.phases);

  const plan = useMemo<FormatPlan>(() => ({
    ...DEFAULT_PLAN,
    points_win: pointsWin,
    points_draw: pointsDraw,
    points_loss: pointsLoss,
    phases,
  }), [phases, pointsWin, pointsDraw, pointsLoss]);

  const error = validateFormatPlan(plan);

  return (
    <ActionForm className="csf-card csf-form" action={action}>
      <input type="hidden" name="plan" value={JSON.stringify(plan)} />
      <div className="csf-form-row">
        <div className="csf-field">
          <label className="csf-label" htmlFor="formatName">Nom du format</label>
          <input className="csf-input" id="formatName" name="name" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="csf-field">
          <label className="csf-label" htmlFor="formatDescription">Description</label>
          <input className="csf-input" id="formatDescription" name="description" maxLength={180} value={description} onChange={(event) => setDescription(event.target.value)} />
        </div>
      </div>
      <div className="csf-form-row">
        <div className="csf-field"><label className="csf-label" htmlFor="pointsWin">Points victoire</label><input className="csf-input" id="pointsWin" type="number" min={0} value={pointsWin} onChange={(event) => setPointsWin(Number(event.target.value))} /></div>
        <div className="csf-field"><label className="csf-label" htmlFor="pointsDraw">Points nul</label><input className="csf-input" id="pointsDraw" type="number" min={0} value={pointsDraw} onChange={(event) => setPointsDraw(Number(event.target.value))} /></div>
        <div className="csf-field"><label className="csf-label" htmlFor="pointsLoss">Points défaite</label><input className="csf-input" id="pointsLoss" type="number" min={0} value={pointsLoss} onChange={(event) => setPointsLoss(Number(event.target.value))} /></div>
      </div>

      <div className="csf-section">
        <div className="csf-spread">
          <strong className="csf-card-title">Phases du format</strong>
          <div className="csf-row">
            <select className="csf-select" aria-label="Type de phase" onChange={(event) => setPhases((current) => [...current, newPhase(event.target.value as PlanPhaseType)])} defaultValue="">
              <option value="" disabled>Ajouter une phase…</option>
              {(Object.keys(TYPE_LABELS) as PlanPhaseType[]).map((type) => <option key={type} value={type}>{TYPE_LABELS[type]}</option>)}
            </select>
          </div>
        </div>
        {phases.map((phase, index) => (
          <div key={`${phase.code}-${index}`} className="csf-card" style={{ marginTop: 12 }}>
            <div className="csf-spread">
              <strong>Phase {index + 1} · {TYPE_LABELS[phase.type]}</strong>
              <button className="csf-btn csf-btn--danger csf-btn--sm" type="button" onClick={() => setPhases((current) => current.filter((_, i) => i !== index))} disabled={phases.length === 1}>Retirer</button>
            </div>
            <div className="csf-form-row">
              <div className="csf-field"><label className="csf-label">Code</label><input className="csf-input" value={phase.code} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, code: event.target.value } : p))} /></div>
              <div className="csf-field"><label className="csf-label">Nom affiché</label><input className="csf-input" value={phase.name} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, name: event.target.value } : p))} /></div>
              {index > 0 ? (
                <div className="csf-field"><label className="csf-label">Après</label>
                  <select className="csf-select" value={phase.source ?? ''} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, source: event.target.value || null } : p))}>
                    <option value="">Indépendante</option>
                    {phases.slice(0, index).map((source) => <option key={source.code} value={source.code}>{source.name}</option>)}
                  </select>
                </div>
              ) : null}
            </div>
            {phase.type === 'group' ? (
              <div className="csf-form-row">
                <div className="csf-field"><label className="csf-label">Groupes</label><input className="csf-input" type="number" min={1} value={phase.groups ?? 2} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, groups: Number(event.target.value) } : p))} /></div>
                <div className="csf-field"><label className="csf-label">Qualifiés / groupe</label><input className="csf-input" type="number" min={1} value={phase.qualifiers_per_group ?? 2} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, qualifiers_per_group: Number(event.target.value) } : p))} /></div>
                <div className="csf-field"><label className="csf-label"><input type="checkbox" checked={Boolean(phase.double_round)} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, double_round: event.target.checked } : p))} /> Aller-retour</label></div>
              </div>
            ) : null}
            {phase.type === 'league' ? (
              <label className="csf-check"><input type="checkbox" checked={Boolean(phase.double_round)} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, double_round: event.target.checked } : p))} /> Aller-retour</label>
            ) : null}
            {phase.type === 'knockout' || phase.type === 'playoff' || phase.type === 'placement' ? (
              <div className="csf-row">
                <label className="csf-check"><input type="checkbox" checked={phase.allow_byes !== false} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, allow_byes: event.target.checked } : p))} /> Exemptions</label>
                <label className="csf-check"><input type="checkbox" checked={Boolean(phase.two_legged)} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, two_legged: event.target.checked } : p))} /> Aller-retour</label>
                <label className="csf-check"><input type="checkbox" checked={Boolean(phase.third_place)} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, third_place: event.target.checked } : p))} /> 3e place</label>
                <label className="csf-check"><input type="checkbox" checked={phase.penalties !== false} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, penalties: event.target.checked } : p))} /> Penalties</label>
              </div>
            ) : null}
            <label className="csf-check"><input type="checkbox" checked={Boolean(phase.auto_advance)} onChange={(event) => setPhases((current) => current.map((p, i) => i === index ? { ...p, auto_advance: event.target.checked } : p))} /> Enchaîner automatiquement après validation complète</label>
          </div>
        ))}
      </div>
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}
      <button className="csf-btn csf-btn--gold" type="submit" disabled={Boolean(error)}>Créer le format multi-phases</button>
    </ActionForm>
  );
}
