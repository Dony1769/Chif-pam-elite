'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Clipboard,
  Crown,
  Loader2,
  LogOut,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  type GameTableMode,
  type GameTablePayload,
  type GameTableSeat,
  seatInitials,
  tableModeLabel,
  tableStatusLabel,
} from '@/lib/game-table';

type Props = {
  game: string;
  title: string;
  floating?: boolean;
};

const MODES: { id: GameTableMode; label: string; max: number }[] = [
  { id: 'solo', label: 'Solo', max: 1 },
  { id: 'duel', label: 'Duel', max: 2 },
  { id: 'ffa3', label: 'Triangle', max: 3 },
  { id: 'team', label: 'Équipe', max: 4 },
];

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? 'Action impossible.');
  }
  return error instanceof Error ? error.message : 'Action impossible.';
}

function SeatRow({ seat, index, me }: { seat: GameTableSeat; index: number; me: string | null }) {
  const mine = seat.user_id === me;
  return (
    <li className={`cpg-seat ${mine ? 'is-me' : ''}`}>
      <span className="cpg-seat__avatar" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {seat.avatar_url ? <img src={seat.avatar_url} alt="" loading="lazy" /> : seatInitials(seat.username)}
      </span>
      <span className="cpg-seat__body">
        <span className="cpg-seat__name">
          {seat.username}
          {seat.is_host ? <Crown size={11} aria-label="Hôte" /> : null}
          {mine ? <em>vous</em> : null}
        </span>
        <span className="cpg-seat__meta">
          Siège {seat.seat_no}
          {seat.rank ? ` · #${seat.rank}` : ''}
        </span>
      </span>
      <span className={`cpg-seat__score ${seat.score > 0 ? 'is-up' : ''}`}>
        {seat.score > 0 ? `+${seat.score.toLocaleString('fr-FR')}` : '0'}
        <small>CP</small>
      </span>
      {seat.rank ? <span className="cpg-seat__rank">#{seat.rank}</span> : <span className="cpg-seat__rank is-empty">{index + 1}</span>}
    </li>
  );
}

export function GameTableDock({ game, title, floating = false }: Props) {
  const [table, setTable] = useState<GameTablePayload | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState<GameTableMode>('duel');
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<string | null>(null);

  const load = useCallback(async (code: string) => {
    const { data, error: rpcError } = await supabase.rpc('cp_table_get', { p_code: code });
    if (rpcError) throw rpcError;
    if (data) {
      setTable(data as GameTablePayload);
      codeRef.current = (data as GameTablePayload).table.code;
    }
  }, []);

  const applyTable = useCallback((payload: GameTablePayload) => {
    setTable(payload);
    codeRef.current = payload.table.code;
    localStorage.setItem(`chifpam.table.${payload.table.game}`, payload.table.code);
    const url = new URL(window.location.href);
    url.searchParams.set('table', payload.table.code);
    window.history.replaceState({}, '', url.toString());
  }, []);

  const clearTable = useCallback(() => {
    setTable(null);
    codeRef.current = null;
    localStorage.removeItem(`chifpam.table.${game}`);
    const url = new URL(window.location.href);
    url.searchParams.delete('table');
    window.history.replaceState({}, '', url.toString());
  }, [game]);

  const join = useCallback(async (code: string) => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('cp_table_join', { p_code: code.trim().toUpperCase() });
      if (rpcError) throw rpcError;
      if (!data) throw new Error('Table indisponible.');
      applyTable(data as GameTablePayload);
      setNotice('Vous êtes assis à la table.');
      setOpen(false);
    } catch (err) {
      localStorage.removeItem(`chifpam.table.${game}`);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [applyTable, game]);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null));
    const code = new URLSearchParams(window.location.search).get('table')
      ?? localStorage.getItem(`chifpam.table.${game}`);
    if (code) {
      void join(code);
    }
  }, [game, join]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (!table) return;
    const id = window.setInterval(() => {
      const code = codeRef.current;
      if (!code) return;
      void load(code).catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(id);
  }, [load, table]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('cp_table_create', {
        p_game: game,
        p_mode: mode,
        p_max_players: maxPlayers,
      });
      if (rpcError) throw rpcError;
      if (!data) throw new Error('Table non créée.');
      applyTable(data as GameTablePayload);
      setNotice('Table créée. Copiez le lien pour inviter vos amis.');
      setOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    if (!table) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('cp_table_start', { p_table_id: table.table.id });
      if (rpcError) throw rpcError;
      if (data) setTable(data as GameTablePayload);
      setNotice('La table est lancée. Bonne partie !');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const close = async () => {
    if (!table) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('cp_table_close', { p_table_id: table.table.id });
      if (rpcError) throw rpcError;
      if (data) setTable(data as GameTablePayload);
      localStorage.removeItem(`chifpam.table.${game}`);
      setNotice('Table clôturée. Classement et XP enregistrés.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!table) {
      clearTable();
      setOpen(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('cp_table_leave', { p_table_id: table.table.id });
      if (rpcError) throw rpcError;
      clearTable();
      setOpen(false);
      setNotice('Vous avez quitté la table.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = async () => {
    if (!table) return;
    const url = new URL(window.location.href);
    url.searchParams.set('table', table.table.code);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Copie impossible. Le code est affiché ci-dessus.');
    }
  };

  const host = Boolean(table && me && table.table.host_id === me);
  const seatCount = table?.seats.length ?? 0;
  const isFinished = table?.table.status === 'finished';

  const panel = (
    <div className="cpg-panel">
      <div className="cpg-panel__head">
        <span className={`cpg-status is-${table?.table.status ?? 'idle'}`} aria-hidden="true" />
        <div className="cpg-panel__title">
          <p>Table de jeu</p>
          <strong>{table ? `#${table.table.code}` : title}</strong>
        </div>
        {table ? (
          <button type="button" className="cpg-iconbtn" onClick={() => void copyInvite()} aria-label="Copier le lien d’invitation">
            {copied ? <Check size={14} /> : <Clipboard size={14} />}
          </button>
        ) : null}
      </div>

      {!table ? (
        <div className="cpg-create">
          <p className="cpg-note">Table amicale : classement et XP, aucune mise CP.</p>
          <div className="cpg-modes" role="group" aria-label="Format de table">
            {MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={mode === item.id ? 'is-active' : ''}
                onClick={() => {
                  setMode(item.id);
                  setMaxPlayers(item.max);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="cpg-create__row">
            <label>
              Sièges
              <select value={maxPlayers} onChange={(event) => setMaxPlayers(Number(event.target.value))}>
                {[1, 2, 3, 4, 5, 6]
                  .filter((value) => value >= (mode === 'duel' ? 2 : mode === 'ffa3' ? 3 : 1))
                  .map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
              </select>
            </label>
            <button type="button" className="cpg-primary" onClick={() => void create()} disabled={busy}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Créer
            </button>
          </div>
          <div className="cpg-join">
            <input
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              placeholder="CODE"
              maxLength={8}
              aria-label="Code de table"
            />
            <button type="button" className="cpg-secondary" onClick={() => void join(joinCode)} disabled={busy || joinCode.length < 4}>
              <LogInIcon /> Rejoindre
            </button>
          </div>
        </div>
      ) : (
        <div className="cpg-tablebody">
          <div className="cpg-tablemeta">
            <span className={`cpg-pill is-${table.table.status}`}>{tableStatusLabel(table.table.status)}</span>
            <span className="cpg-pill">{tableModeLabel(table.table.mode)}</span>
            <span className="cpg-pill"><Users size={10} /> {seatCount}/{table.table.max_players}</span>
          </div>
          <ul className="cpg-seats">
            {table.seats.map((seat, index) => <SeatRow key={seat.user_id} seat={seat} index={index} me={me} />)}
            {Array.from({ length: Math.max(0, table.table.max_players - table.seats.length) }).map((_, index) => (
              <li key={`empty-${index}`} className="cpg-seat is-empty">
                <span className="cpg-seat__avatar"><Users size={13} /></span>
                <span className="cpg-seat__body"><span className="cpg-seat__name">Siège libre</span><span className="cpg-seat__meta">En attente</span></span>
              </li>
            ))}
          </ul>

          {isFinished ? (
            <div className="cpg-result">
              <Trophy size={15} />
              <p>{table.seats.find((seat) => seat.rank === 1)?.username ?? 'Joueur'} remporte la table.</p>
              <span>{table.seats.some((seat) => seat.xp_awarded > 0) ? 'XP attribuée · classement figé' : 'Table solo : XP non attribuée'}</span>
            </div>
          ) : null}

          <div className="cpg-actions">
            {host && table.table.status === 'open' ? (
              <button type="button" className="cpg-primary" onClick={() => void start()} disabled={busy || seatCount < 1}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Lancer
              </button>
            ) : null}
            {host && table.table.status === 'live' ? (
              <button type="button" className="cpg-primary" onClick={() => void close()} disabled={busy}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Clôturer
              </button>
            ) : null}
            <button type="button" className="cpg-secondary" onClick={() => void leave()} disabled={busy}>
              <LogOut size={13} /> Quitter
            </button>
            <button type="button" className="cpg-iconbtn" onClick={() => void load(table.table.code).catch(() => undefined)} aria-label="Rafraîchir">
              <RefreshCw size={13} />
            </button>
          </div>
          <p className="cpg-note"><Radio size={10} /> Score live = variation nette de CP depuis l’arrivée.</p>
        </div>
      )}

      {notice ? <p className="cpg-notice">{notice}</p> : null}
      {error ? <p className="cpg-error" role="alert">{error}</p> : null}
    </div>
  );

  return (
    <>
      <aside className={`cpg-rail ${floating ? 'is-floating' : ''}`} aria-label="Table de jeu">{panel}</aside>
      <button type="button" className={`cpg-fab ${floating ? 'is-floating' : ''}`} onClick={() => setOpen(true)} aria-label="Ouvrir la table de jeu">
        <Users size={15} />
        <span>Table</span>
        <b>{seatCount || '+'}</b>
      </button>
      {open ? (
        <div className="cpg-modal" role="dialog" aria-modal="true" aria-label="Table de jeu" onClick={() => setOpen(false)}>
          <div className="cpg-modal__panel" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="cpg-modal__close" onClick={() => setOpen(false)} aria-label="Fermer">
              <X size={16} />
            </button>
            {panel}
          </div>
        </div>
      ) : null}
    </>
  );
}

function LogInIcon() {
  return <Plus size={13} />;
}
