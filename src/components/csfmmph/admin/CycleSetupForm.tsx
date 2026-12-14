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
  const [label, setLabel] = useState(defaultLabel);
  const [direct, setDirect] = useState(defaultDirect);
  const [playoff, setPlayoff] = useState(String(defaultPlayoff));
  const [copyPrevious, setCopyPrevious] = useState(hasPrevious);
  const format = getCycleFormat(formatId);

  return (
    <ActionForm
      action={action}
      className="csf-card csf-form csf-cycle-form"
      data-csf-tour="cycle-setup"
      confirm={{
        title: 'Créer et lancer la saison ?',
        body: 'La saison en cours est clôturée, puis la suivante est ouverte dans tous les championnats principaux. Les inscriptions restent ensuite ouvertes jusqu’à l’effectif complet.',
        details: [
          { label: 'Saison', value: label || '—' },
          { label: 'Players par championnat', value: capacity },
          { label: 'Qualifiés directs', value: `1 à ${direct}` },
          { label: 'Barrage', value: playoff === '1' ? '5e de chaque ligue' : 'aucun' },
          { label: 'Effectifs', value: copyPrevious ? 'repris de la saison précédente' : 'à constituer' },
        ],
        confirmLabel: 'Créer la saison',
        note: 'Les calendriers se génèrent dès que l’effectif est complet. Une fois lancée, la saison ne se supprime pas : elle se clôture.',
      }}
    >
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
          <input
            className="csf-input"
            id="cycleLabel"
            name="label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            required
            maxLength={24}
          />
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
          <input
            className="csf-input"
            id="cycleDirect"
            name="direct"
            type="number"
            min={0}
            max={16}
            value={direct}
            onChange={(event) => setDirect(Number(event.target.value))}
            required
          />
          <span className="csf-small csf-muted">Positions 1 à {direct} → Ligue des Champions.</span>
        </div>
        <div className="csf-field">
          <label className="csf-label" htmlFor="cyclePlayoff">Barragistes</label>
          <select
            className="csf-select"
            id="cyclePlayoff"
            name="playoff"
            value={playoff}
            onChange={(event) => setPlayoff(event.target.value)}
          >
            <option value="0">Aucun barrage</option>
            <option value="1">1 player (5e)</option>
          </select>
          <span className="csf-small csf-muted">Le 5e de chaque ligue joue le barrage ; les 4 premiers rejoignent la Ligue des Champions.</span>
        </div>
      </div>

      <label className="csf-check">
        <input
          type="checkbox"
          name="copyPrevious"
          checked={copyPrevious}
          onChange={(event) => setCopyPrevious(event.target.checked)}
        />
        Reprendre les players de la saison précédente
      </label>
      <p className="csf-small csf-muted">
        Une seule action crée la saison dans tous les championnats principaux. Si les effectifs sont complets, les calendriers sont générés immédiatement.
      </p>
      <button className="csf-btn csf-btn--gold" type="submit">Créer et lancer la saison</button>
    </ActionForm>
  );
}
