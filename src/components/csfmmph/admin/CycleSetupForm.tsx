'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { CYCLE_FORMATS, getCycleFormat } from '@/lib/csfmmph/cycle';
import type { CsfActionResult } from '@/lib/csfmmph/action-result';

type CycleSetupFormProps = {
  action: (formData: FormData) => Promise<CsfActionResult>;
  defaultLabel: string;
  defaultCapacity: number;
  defaultDirect: number;
  defaultPlayoff: number;
  hasPrevious: boolean;
};

export function CycleSetupForm({
  action,
  defaultLabel,
  defaultCapacity,
  defaultDirect,
  defaultPlayoff,
  hasPrevious,
}: CycleSetupFormProps) {
  const initialFormat = CYCLE_FORMATS.find((item) => item.capacity === defaultCapacity) ?? CYCLE_FORMATS[0];
  const [formatId, setFormatId] = useState(initialFormat.id);
  const [capacity, setCapacity] = useState(defaultCapacity);
  const format = getCycleFormat(formatId);

  return (
    <ActionForm action={action} className="csf-card csf-form csf-cycle-form" data-csf-tour="cycle-setup">
      <input type="hidden" name="formatPreset" value={formatId} />
      <div className="csf-format-picker" role="group" aria-label="Format européen">
        {CYCLE_FORMATS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`csf-format-card${formatId === item.id ? ' is-active' : ''}`}
            aria-pressed={formatId === item.id}
            onClick={() => {
              setFormatId(item.id);
              setCapacity(item.capacity);
            }}
          >
            <span className="csf-format-card__name">{item.label}</span>
            <strong>{item.capacity}</strong>
            <small>{item.note}</small>
          </button>
        ))}
      </div>

      <div className="csf-form-row">
        <div className="csf-field">
          <label className="csf-label" htmlFor="cycleLabel">Nom de la saison</label>
          <input className="csf-input" id="cycleLabel" name="label" defaultValue={defaultLabel} required maxLength={24} />
        </div>
        <div className="csf-field">
          <label className="csf-label" htmlFor="cycleCapacity">Players par championnat</label>
          <input
            className="csf-input"
            id="cycleCapacity"
            name="capacity"
            type="number"
            min={2}
            max={128}
            value={capacity}
            onChange={(event) => setCapacity(Number(event.target.value))}
            required
          />
          <span className="csf-small csf-muted">Format {format.label} · {format.matchdays} journées.</span>
        </div>
      </div>

      <div className="csf-form-row">
        <div className="csf-field">
          <label className="csf-label" htmlFor="cycleDirect">Qualifiés directs</label>
          <input className="csf-input" id="cycleDirect" name="direct" type="number" min={0} max={16} defaultValue={defaultDirect} required />
          <span className="csf-small csf-muted">Positions 1 à {defaultDirect} → Ligue des Champions.</span>
        </div>
        <div className="csf-field">
          <label className="csf-label" htmlFor="cyclePlayoff">Barragistes</label>
          <select className="csf-select" id="cyclePlayoff" name="playoff" defaultValue={String(defaultPlayoff)}>
            <option value="0">Aucun barrage</option>
            <option value="1">1 player</option>
            <option value="2">2 players</option>
          </select>
          <span className="csf-small csf-muted">Les positions suivantes passent par le barrage.</span>
        </div>
      </div>

      <label className="csf-check">
        <input type="checkbox" name="copyPrevious" defaultChecked={hasPrevious} />
        Reprendre les players de la saison précédente
      </label>
      <p className="csf-small csf-muted">
        Une seule action crée la saison dans tous les championnats principaux. Si les effectifs sont complets, les calendriers sont générés immédiatement.
      </p>
      <button className="csf-btn csf-btn--gold" type="submit">Créer et lancer la saison</button>
    </ActionForm>
  );
}
