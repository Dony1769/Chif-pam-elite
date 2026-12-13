'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { ParticipationLogoUploader } from '@/components/csfmmph/ParticipationLogoUploader';
import { CsfLogo } from '@/components/csfmmph/ui';
import {
  replaceParticipantAction,
  setParticipationClubAction,
} from '@/app/csfmmph/competition-actions';

export type IdentityParticipant = {
  participation_id: string;
  nickname: string;
  community_code: string | null;
  club_id: string | null;
  club_name: string | null;
  logo_path: string | null;
};

export type IdentityClub = {
  club_id: string;
  name: string;
  authorized: boolean;
  held_by: string | null;
  held_by_nickname: string | null;
};

type IdentityMember = { id: string; nickname: string; community_code: string | null };

type Props = {
  seasonId: string;
  participants: IdentityParticipant[];
  clubs: IdentityClub[];
  availableMembers: IdentityMember[];
  locked: boolean;
  canReplace: boolean;
};

type Filter = 'all' | 'missing' | 'assigned';

export function ParticipantsIdentity({
  seasonId,
  participants,
  clubs,
  availableMembers,
  locked,
  canReplace,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const listRef = useRef<HTMLDivElement>(null);

  const missingCount = participants.filter((participant) => !participant.club_id).length;
  const assignedCount = participants.length - missingCount;

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return participants
      .filter((participant) => {
        if (filter === 'missing' && participant.club_id) return false;
        if (filter === 'assigned' && !participant.club_id) return false;
        if (!term) return true;
        return [participant.nickname, participant.community_code, participant.club_name]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .sort((left, right) => Number(Boolean(left.club_id)) - Number(Boolean(right.club_id))
        || left.nickname.localeCompare(right.nickname));
  }, [participants, query, filter]);

  useEffect(() => {
    const openFromHash = () => {
      const hash = window.location.hash;
      if (!hash.startsWith('#participant-')) return;
      const target = document.querySelector<HTMLDetailsElement>(hash);
      if (target && !target.open) {
        target.open = true;
        target.scrollIntoView({ block: 'nearest' });
      }
    };
    const timer = window.setTimeout(openFromHash, 120);
    window.addEventListener('hashchange', openFromHash);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('hashchange', openFromHash);
    };
  }, []);

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: 'Tous', count: participants.length },
    { key: 'missing', label: 'Sans club', count: missingCount },
    { key: 'assigned', label: 'Avec club', count: assignedCount },
  ];

  return (
    <div className="csf-identity">
      <div className="csf-identity__bar">
        <div className="csf-identity__search">
          <Search size={15} strokeWidth={2} aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un player, un code, un club…"
            aria-label="Rechercher un player"
          />
        </div>
        <div className="csf-identity__chips" role="group" aria-label="Filtrer par club">
          {filters.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`csf-identity__chip${filter === item.key ? ' is-active' : ''}`}
              data-tone={item.key}
              onClick={() => setFilter(item.key)}
              aria-pressed={filter === item.key}
            >
              {item.label}
              <span>{item.count}</span>
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="csf-hint">
          {participants.length === 0
            ? 'Ajoutez d’abord des participants.'
            : 'Aucun player ne correspond à cette recherche.'}
        </p>
      ) : (
        <div className="csf-identity__list" ref={listRef}>
          {rows.map((participant) => {
            const nickname = participant.nickname || 'Player';
            const currentClubId = participant.club_id ?? '';
            return (
              <details
                key={participant.participation_id}
                id={`participant-${participant.participation_id}`}
                className="csf-id-row"
                data-missing={participant.club_id ? 'false' : 'true'}
                onToggle={(event) => {
                  if (event.currentTarget.open) {
                    event.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                  }
                }}
              >
                <summary className="csf-id-row__summary">
                  <CsfLogo path={participant.logo_path} name={nickname} />
                  <span className="csf-id-row__identity">
                    <span className="csf-id-row__name">{nickname}</span>
                    {participant.community_code ? (
                      <span className="csf-id-row__code">{participant.community_code}</span>
                    ) : null}
                  </span>
                  <span className={`csf-id-row__club${participant.club_id ? '' : ' is-missing'}`}>
                    {participant.club_id ? (
                      <ShieldCheck size={13} strokeWidth={2.2} aria-hidden />
                    ) : (
                      <ShieldAlert size={13} strokeWidth={2.2} aria-hidden />
                    )}
                    {participant.club_name || 'Sans club'}
                  </span>
                  <ChevronDown className="csf-id-row__chevron" size={16} strokeWidth={2.2} aria-hidden />
                </summary>

                <div className="csf-id-row__body">
                  {!locked ? (
                    <>
                      <div className="csf-participant__block">
                        <div className="csf-kicker">Club du championnat</div>
                        <ActionForm className="csf-row" action={setParticipationClubAction}>
                          <input type="hidden" name="seasonId" value={seasonId} />
                          <input type="hidden" name="participationId" value={participant.participation_id} />
                          <label className="csf-label" htmlFor={`club-${participant.participation_id}`}>
                            Club de {nickname}
                          </label>
                          <select
                            className="csf-select"
                            id={`club-${participant.participation_id}`}
                            name="clubId"
                            defaultValue={currentClubId}
                            style={{ maxWidth: 280 }}
                          >
                            <option value="">Sans club</option>
                            {clubs.map((club) => {
                              const takenByOther = club.held_by && club.held_by !== participant.participation_id
                                ? club.held_by_nickname
                                : null;
                              return (
                                <option key={club.club_id} value={club.club_id} disabled={Boolean(takenByOther)}>
                                  {club.name}
                                  {club.authorized ? '' : ' · hors saison'}
                                  {takenByOther ? ` · déjà pris (${takenByOther})` : ''}
                                </option>
                              );
                            })}
                          </select>
                          <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Affecter ce club</button>
                        </ActionForm>
                        {currentClubId ? (
                          <ActionForm action={setParticipationClubAction}>
                            <input type="hidden" name="seasonId" value={seasonId} />
                            <input type="hidden" name="participationId" value={participant.participation_id} />
                            <input type="hidden" name="clubId" value="" />
                            <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Retirer le club</button>
                          </ActionForm>
                        ) : null}
                      </div>

                      <div className="csf-participant__block">
                        <div className="csf-kicker">Logo du championnat</div>
                        <ParticipationLogoUploader
                          participationId={participant.participation_id}
                          seasonId={seasonId}
                          name={nickname}
                          currentPath={participant.logo_path}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="csf-hint">
                      Saison clôturée : l’identité des players est figée dans les archives.
                    </p>
                  )}

                  {canReplace && !locked ? (
                    <div className="csf-participant__block">
                      <div className="csf-kicker">Remplacer le player</div>
                      <ActionForm className="csf-row" action={replaceParticipantAction}>
                        <input type="hidden" name="seasonId" value={seasonId} />
                        <input type="hidden" name="participationId" value={participant.participation_id} />
                        <select className="csf-select" name="memberId" defaultValue="" required style={{ maxWidth: 220 }}>
                          <option value="">Player entrant…</option>
                          {availableMembers.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.nickname} · {member.community_code}
                            </option>
                          ))}
                        </select>
                        <input className="csf-input" name="reason" placeholder="Motif (départ, indisponibilité…)" required style={{ maxWidth: 240 }} />
                        <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Remplacer</button>
                      </ActionForm>
                      <p className="csf-hint">
                        Le club, le logo et les statistiques restent attachés à l’équipe ; seul le player change.
                      </p>
                    </div>
                  ) : null}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
