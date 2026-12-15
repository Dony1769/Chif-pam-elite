'use client';

import { ChevronDown, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { removeLegacyHonourAction, saveLegacyHonourAction } from '@/app/csfmmph/actions';
import {
  LEGACY_ADMIN_FILTERS,
  LEGACY_ADMIN_SORTS,
  buildHonourCards,
  filterHonourCards,
  honourTotals,
  nextTitlesCount,
  sortHonourCards,
  type AdminHonour,
  type HonourCard,
  type LegacyAdminFilter,
  type LegacyAdminSort,
} from '@/lib/csfmmph/legacy-honours-admin';

type MemberOption = { id: string; nickname: string; community_code: string | null; status: string };
type ChampionshipOption = { id: string; name: string };
type TrophyOption = { code: string; name: string };

type Props = {
  honours: AdminHonour[];
  members: MemberOption[];
  championships: ChampionshipOption[];
  trophies: TrophyOption[];
  returnTo: string;
  /** `?member=<id>` : ouvre la saisie sur ce player (lien depuis un profil). */
  preselectedMember?: string | null;
};

type Draft = { memberId: string; championshipId: string; trophyCode: string; mode: 'add' | 'set'; count: number };

const EMPTY_DRAFT: Draft = { memberId: '', championshipId: '', trophyCode: '', mode: 'add', count: 1 };

export function LegacyHonoursAdmin({
  honours,
  members,
  championships,
  trophies,
  returnTo,
  preselectedMember,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LegacyAdminFilter>('all');
  const [championshipId, setChampionshipId] = useState('');
  const [sort, setSort] = useState<LegacyAdminSort>('name-asc');
  const [draft, setDraft] = useState<Draft>({ ...EMPTY_DRAFT, memberId: preselectedMember ?? '' });
  const [fixing, setFixing] = useState<string | null>(null);
  const composeRef = useRef<HTMLDetailsElement>(null);
  const memberSelectRef = useRef<HTMLSelectElement>(null);

  const cards = useMemo(() => buildHonourCards(honours), [honours]);
  const totals = useMemo(() => honourTotals(cards), [cards]);
  const rows = useMemo(
    () => sortHonourCards(filterHonourCards(cards, { query, filter, championshipId }), sort),
    [cards, query, filter, championshipId, sort],
  );

  const openCompose = (memberId?: string) => {
    const details = composeRef.current;
    if (details && !details.open) details.open = true;
    if (memberId) {
      setDraft((current) => ({ ...current, memberId }));
      if (memberSelectRef.current) memberSelectRef.current.value = memberId;
    }
    details?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  useEffect(() => {
    if (!preselectedMember) return;
    const details = composeRef.current;
    if (details) {
      details.open = true;
      details.scrollIntoView({ block: 'start' });
    }
    // La query `?member=` ne sert qu'à l'ouverture : on la retire pour que les
    // actions suivantes rafraîchissent la page sur place, sans perdre le contexte.
    window.history.replaceState(null, '', window.location.pathname);
  }, [preselectedMember]);

  const existing = useMemo(() => {
    if (!draft.memberId || !draft.championshipId || !draft.trophyCode) return 0;
    return honours
      .filter(
        (honour) =>
          honour.member_id === draft.memberId &&
          honour.championship_id === draft.championshipId &&
          (honour.trophy?.code ?? '') === draft.trophyCode,
      )
      .reduce((total, honour) => total + Number(honour.titles_count ?? 1), 0);
  }, [honours, draft.memberId, draft.championshipId, draft.trophyCode]);

  const after = nextTitlesCount(existing, draft.count, draft.mode);

  return (
    <div className="csf-legacy">
      <details className="csf-legacy__compose" ref={composeRef} data-csf-tour="legacy-honour-form">
        <summary className="csf-legacy__compose-summary">
          <Plus size={16} strokeWidth={2.4} aria-hidden />
          <span>Ajouter ou corriger un titre</span>
          <span className="csf-legacy__compose-hint">
            {totals.titles} titre(s) · {totals.players} player(s)
          </span>
          <ChevronDown className="csf-legacy__chevron" size={16} strokeWidth={2.2} aria-hidden />
        </summary>

        <ActionForm
          className="csf-form csf-legacy__compose-body"
          action={saveLegacyHonourAction}
          resetOnSuccess
          onReset={() => setDraft({ ...EMPTY_DRAFT, memberId: memberSelectRef.current?.value ?? '' })}
          onChange={(event) => {
            const data = new FormData(event.currentTarget);
            setDraft({
              memberId: String(data.get('memberId') ?? ''),
              championshipId: String(data.get('championshipId') ?? ''),
              trophyCode: String(data.get('trophyCode') ?? ''),
              mode: data.get('mode') === 'set' ? 'set' : 'add',
              count: Number(data.get('titlesCount') ?? 1),
            });
          }}
          confirm={{
            title: 'Enregistrer ce titre historique ?',
            body: 'Le titre rejoint le palmarès public du player, à côté des trophées officiels. En mode « Ajouter », un titre déjà présent s’additionne (2 Coupes du Monde = ×2) au lieu de le remplacer.',
            details: [
              { label: 'Portée', value: 'titre antérieur à la plateforme' },
              { label: 'Visible sur', value: 'profil du player et page Palmarès' },
            ],
            confirmLabel: 'Enregistrer le titre',
            note: 'Le mode « Définir le total » corrige une saisie erronée ; la suppression reste possible depuis la fiche du player ci-dessous.',
          }}
        >
          <input type="hidden" name="redirectTo" value={returnTo} />
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyMember">Player</label>
              <select
                className="csf-select"
                id="legacyMember"
                name="memberId"
                ref={memberSelectRef}
                defaultValue={preselectedMember ?? ''}
                required
              >
                <option value="">Choisir un player…</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.nickname} · {member.community_code}{member.status === 'active' ? '' : ' (inactif)'}
                  </option>
                ))}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyChampionship">Championnat</label>
              <select
                className="csf-select"
                id="legacyChampionship"
                name="championshipId"
                required
              >
                <option value="">Choisir un championnat…</option>
                {championships.map((championship) => (
                  <option key={championship.id} value={championship.id}>{championship.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyTrophy">Distinction</label>
              <select
                className="csf-select"
                id="legacyTrophy"
                name="trophyCode"
                required
              >
                <option value="">Choisir une distinction…</option>
                {trophies.map((trophy) => (
                  <option key={trophy.code} value={trophy.code}>{trophy.name}</option>
                ))}
              </select>
            </div>
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyCount">Nombre de titres</label>
              <input
                className="csf-input"
                id="legacyCount"
                name="titlesCount"
                type="number"
                min={1}
                max={99}
                defaultValue={1}
                required
              />
            </div>
          </div>
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="legacyMode">Opération</label>
              <select
                className="csf-select"
                id="legacyMode"
                name="mode"
                defaultValue="add"
              >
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
          <div className="csf-legacy__compose-foot">
            <button className="csf-btn csf-btn--gold" type="submit">Enregistrer le titre</button>
            <p className="csf-hint" aria-live="polite">
              {existing > 0
                ? `Ce player a déjà ×${existing} sur cette distinction : l’opération donne ×${after}.`
                : draft.trophyCode
                  ? 'Nouvelle distinction pour ce player.'
                  : 'Choisissez un player, un championnat et une distinction.'}
            </p>
          </div>
        </ActionForm>
      </details>

      <div className="csf-stats csf-legacy__stats">
        <div className="csf-stat"><b>{totals.titles}</b><span>Titres</span></div>
        <div className="csf-stat"><b>{totals.players}</b><span>Players décorés</span></div>
        <div className="csf-stat"><b>{totals.championships}</b><span>Championnats</span></div>
        <div className="csf-stat" data-tone={totals.missingPeriod > 0 ? 'warn' : undefined}>
          <b>{totals.missingPeriod}</b><span>Sans période</span>
        </div>
      </div>

      <div className="csf-legacy__bar" data-csf-tour="legacy-honour-toolbar">
        <div className="csf-identity__search">
          <Search size={15} strokeWidth={2} aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un player, un code, un championnat, une distinction…"
            aria-label="Rechercher un titre historique"
          />
        </div>
        <select
          className="csf-select csf-legacy__select"
          value={championshipId}
          onChange={(event) => setChampionshipId(event.target.value)}
          aria-label="Filtrer par championnat"
        >
          <option value="">Tous les championnats</option>
          {championships.map((championship) => (
            <option key={championship.id} value={championship.id}>{championship.name}</option>
          ))}
        </select>
        <select
          className="csf-select csf-legacy__select"
          value={sort}
          onChange={(event) => setSort(event.target.value as LegacyAdminSort)}
          aria-label="Trier les players"
        >
          {LEGACY_ADMIN_SORTS.map((option) => (
            <option key={option.key} value={option.key}>{option.label}</option>
          ))}
        </select>
        <div className="csf-identity__chips" role="group" aria-label="Filtrer les titres">
          {LEGACY_ADMIN_FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`csf-identity__chip${filter === item.key ? ' is-active' : ''}`}
              onClick={() => setFilter(item.key)}
              aria-pressed={filter === item.key}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="csf-hint csf-legacy__empty">
          {honours.length === 0
            ? 'Aucun titre historique saisi. Ouvrez la saisie ci-dessus pour enregistrer le premier.'
            : 'Aucun player ne correspond à cette recherche.'}
        </p>
      ) : (
        <div className="csf-legacy__list">
          {rows.map((card) => (
            <HonourRow
              key={card.memberId}
              card={card}
              returnTo={returnTo}
              fixing={fixing}
              onFix={setFixing}
              onAdd={() => openCompose(card.memberId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function HonourRow({
  card,
  returnTo,
  fixing,
  onFix,
  onAdd,
}: {
  card: HonourCard;
  returnTo: string;
  fixing: string | null;
  onFix: (id: string | null) => void;
  onAdd: () => void;
}) {
  return (
    <details id={`legacy-${card.memberId}`} className="csf-legacy-row">
      <summary className="csf-legacy-row__summary">
        <span className="csf-legacy-row__identity">
          <span className="csf-legacy-row__name">{card.name}</span>
          <span className="csf-legacy-row__code">{card.code ?? '—'}</span>
        </span>
        <span className="csf-legacy-row__tally">
          <b>×{card.titles}</b>
          <small>
            {card.championships} championnat{card.championships > 1 ? 's' : ''}
          </small>
        </span>
        {card.missingPeriod > 0 ? (
          <span className="csf-legacy-row__flag">{card.missingPeriod} sans période</span>
        ) : null}
        <ChevronDown className="csf-legacy__chevron" size={16} strokeWidth={2.2} aria-hidden />
      </summary>

      <div className="csf-legacy-row__body">
        {card.groups.map((group) => (
          <div key={group.key} className="csf-legacy-group">
            <div className="csf-legacy-group__head">
              <b>{group.championship?.name ?? 'Championnat'}</b>
              <span className="csf-legacy-group__count">
                {group.honours.reduce((total, honour) => total + Number(honour.titles_count ?? 1), 0)} titre(s)
              </span>
            </div>
            <ul className="csf-legacy-group__list">
              {(group.honours as AdminHonour[]).map((honour) => {
                const count = Number(honour.titles_count ?? 1);
                const isFixing = fixing === honour.id;
                return (
                  <li key={honour.id} className="csf-legacy-tile" data-fixing={isFixing ? 'true' : undefined}>
                    <div className="csf-legacy-tile__head">
                      <span className="csf-legacy-tile__name">{honour.trophy?.name ?? 'Distinction'}</span>
                      <span className="csf-legacy-tile__count">×{count}</span>
                      {honour.period_label ? (
                        <span className="csf-legacy-tile__period">{honour.period_label}</span>
                      ) : (
                        <span className="csf-legacy-tile__period is-missing">période à compléter</span>
                      )}
                      {honour.note ? <span className="csf-legacy-tile__note">{honour.note}</span> : null}
                    </div>

                    <div className="csf-legacy-tile__actions">
                      <ActionForm
                        action={saveLegacyHonourAction}
                        className="csf-row"
                        confirm={{
                          title: 'Ajouter un titre supplémentaire ?',
                          body: `« ${honour.trophy?.name ?? 'Distinction'} » pour ${card.name} passe de ×${count} à ×${Math.min(99, count + 1)}. Le titre existant est conservé.`,
                          confirmLabel: 'Ajouter un titre',
                          note: 'Utilisez la saisie en haut de page pour en ajouter plusieurs à la fois.',
                        }}
                      >
                        <input type="hidden" name="memberId" value={honour.member_id} />
                        <input type="hidden" name="championshipId" value={honour.championship_id} />
                        <input type="hidden" name="trophyCode" value={honour.trophy?.code ?? ''} />
                        <input type="hidden" name="mode" value="add" />
                        <input type="hidden" name="titlesCount" value="1" />
                        <input type="hidden" name="redirectTo" value={returnTo} />
                        <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">+1</button>
                      </ActionForm>

                      <button
                        type="button"
                        className="csf-btn csf-btn--ghost csf-btn--sm"
                        onClick={() => onFix(isFixing ? null : honour.id)}
                        aria-expanded={isFixing}
                      >
                        {isFixing ? 'Fermer' : 'Corriger'}
                      </button>

                      <ActionForm
                        action={removeLegacyHonourAction}
                        className="csf-row"
                        confirm={{
                          title: 'Supprimer ce titre ?',
                          body: `Le titre « ${honour.trophy?.name ?? 'distinction'} » de ${card.name} disparaît du palmarès public.`,
                          tone: 'danger',
                          confirmLabel: 'Supprimer',
                          note: 'Cette action est définitive : le titre devra être ressaisi.',
                        }}
                      >
                        <input type="hidden" name="honourId" value={honour.id} />
                        <input type="hidden" name="redirectTo" value={returnTo} />
                        <button className="csf-btn csf-btn--danger csf-btn--sm" type="submit">
                          <Trash2 size={13} strokeWidth={2.2} aria-hidden /> Supprimer
                        </button>
                      </ActionForm>
                    </div>

                    {isFixing ? (
                      <ActionForm
                        action={async (formData) => {
                          const result = await saveLegacyHonourAction(formData);
                          if (result?.ok !== false) onFix(null);
                          return result;
                        }}
                        className="csf-row csf-legacy-tile__fix"
                        confirm={{
                          title: 'Corriger le total de ce titre ?',
                          body: `« ${honour.trophy?.name ?? 'Distinction'} » pour ${card.name} est fixé à la valeur saisie, en remplacement de ×${count}.`,
                          confirmLabel: 'Corriger le total',
                        }}
                      >
                        <input type="hidden" name="memberId" value={honour.member_id} />
                        <input type="hidden" name="championshipId" value={honour.championship_id} />
                        <input type="hidden" name="trophyCode" value={honour.trophy?.code ?? ''} />
                        <input type="hidden" name="mode" value="set" />
                        <input type="hidden" name="periodLabel" value={honour.period_label ?? ''} />
                        <input type="hidden" name="note" value={honour.note ?? ''} />
                        <input type="hidden" name="redirectTo" value={returnTo} />
                        <label className="csf-label" htmlFor={`fix-${honour.id}`}>Total exact</label>
                        <input
                          className="csf-input csf-legacy-tile__input"
                          id={`fix-${honour.id}`}
                          name="titlesCount"
                          type="number"
                          min={1}
                          max={99}
                          defaultValue={count}
                          required
                        />
                        <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Définir</button>
                      </ActionForm>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm csf-legacy-row__add" onClick={onAdd}>
          <Plus size={13} strokeWidth={2.4} aria-hidden /> Ajouter un titre à {card.name}
        </button>
      </div>
    </details>
  );
}
