'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, Coins, Filter, Gamepad2, Search, ShieldCheck, Swords, Users, Zap } from 'lucide-react';
import { ARENA_MODES, GAME_CATALOG } from '@/lib/chifpam/catalog';
import { GameCard } from '@/components/chifpam/GameCard';
import { Pill, Reveal, SectionHeading } from '@/components/chifpam/ui';
import { GameGlyph } from '@/components/chifpam/icons';

const CATEGORIES = ['Tous', ...Array.from(new Set(GAME_CATALOG.map((game) => game.category)))];

export function ArcadeExperience({ jetonsCp, level }: { jetonsCp: number; level: number }) {
  const [category, setCategory] = useState('Tous');
  const [query, setQuery] = useState('');

  const games = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAME_CATALOG.filter((game) => {
      const inCategory = category === 'Tous' || game.category === category;
      const inQuery = !q || `${game.name} ${game.tagline} ${game.category}`.toLowerCase().includes(q);
      return inCategory && inQuery;
    });
  }, [category, query]);

  return (
    <div className="space-y-7">
      <section className="cpn-hero">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Gamepad2 size={12} /> Arcade ChifPam</p>
            <h1 className="cpn-h1 mt-3">Huit terrains.<br />Une seule session.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Des jeux courts, lisibles, avec ticket et plafond. Chaque partie ouvre un ticket,
              chaque gain est plafonné, chaque CP est journalisé.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Pill tone="accent"><Coins size={11} /> {jetonsCp.toLocaleString('fr-FR')} CP</Pill>
              <Pill>Niveau {level}</Pill>
              <Pill tone="gold"><ShieldCheck size={11} /> Règlement serveur</Pill>
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Accès rapide</p>
            <div className="mt-3 grid gap-2">
              <Link href="/client/arena" className="cpn-btn cpn-btn--gold cpn-btn--block">
                <Swords size={15} /> Arène multijoueur <ArrowRight size={14} />
              </Link>
              <Link href="/client/uno" className="cpn-btn cpn-btn--block">
                <Users size={15} /> Salon UNO Live
              </Link>
              <Link href="/client/leaderboard" className="cpn-btn cpn-btn--block">
                <Zap size={15} /> Classements
              </Link>
            </div>
            <p className="cpn-small mt-4">
              Les mises sont débitées à l’ouverture du ticket. Un gain ne peut jamais dépasser
              le plafond du jeu ni le budget utilisateurs disponible.
            </p>
          </div>
        </div>
      </section>

      <Reveal>
        <div className="flex flex-col gap-3 rounded-2xl border border-white/8 bg-white/3 p-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
            <Filter size={14} className="shrink-0 text-white/35" />
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] transition ${
                  category === item
                    ? 'border-[rgba(110,231,200,.4)] bg-[rgba(110,231,200,.14)] text-[var(--cpn-accent)]'
                    : 'border-white/8 bg-white/3 text-white/45 hover:text-white/75'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/8 bg-white/4 px-3">
            <Search size={14} className="text-white/35" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher un jeu…"
              className="h-9 w-full bg-transparent text-xs text-white outline-none placeholder:text-white/30"
            />
          </div>
        </div>
      </Reveal>

      <Reveal>
        <SectionHeading kicker="Catalogue" title={`${games.length} jeu${games.length > 1 ? 'x' : ''} disponible${games.length > 1 ? 's' : ''}`} />
        <div className="cpn-grid cpn-grid--3">
          {games.map((game) => <GameCard key={game.id} game={game} />)}
        </div>
        {games.length === 0 ? (
          <div className="cpn-card cpn-card__pad mt-3 text-center">
            <p className="text-sm font-bold text-white/70">Aucun jeu pour ce filtre</p>
            <button type="button" onClick={() => { setCategory('Tous'); setQuery(''); }} className="cpn-btn cpn-btn--sm mt-3">Réinitialiser</button>
          </div>
        ) : null}
      </Reveal>

      <Reveal>
        <SectionHeading kicker="Multijoueur" title="L’arène, trois formats" action={<Link href="/client/arena" className="cpn-btn cpn-btn--sm">Entrer <ArrowRight size={13} /></Link>} />
        <div className="cpn-grid cpn-grid--3">
          {ARENA_MODES.map((mode) => (
            <div key={mode.id} data-accent={mode.accent} className="cpn-card">
              <div className="cpn-card__pad">
                <span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/5 text-[var(--cpn-accent)]">
                  <GameGlyph name={mode.icon} size={20} />
                </span>
                <p className="mt-4 text-sm font-bold">{mode.title}</p>
                <p className="cpn-small mt-1">{mode.description}</p>
                <div className="mt-3 flex items-center justify-between">
                  <Pill>{mode.players} joueurs</Pill>
                  <Link href="/client/arena" className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--cpn-accent)]">Ouvrir</Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Reveal>

      <Reveal>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['Ticket serveur', 'La mise est débitée par une fonction PostgreSQL, pas par le navigateur.'],
            ['Gain plafonné', 'Le multiplicateur maximal est fixé au démarrage et vérifié à la clôture.'],
            ['Budget réel', 'Les récompenses utilisateurs viennent d’un budget alimenté par les revenus encaissés.'],
          ].map(([title, text]) => (
            <div key={title} className="cpn-card cpn-card__pad">
              <p className="cpn-kicker cpn-kicker--accent">{title}</p>
              <p className="cpn-small mt-2">{text}</p>
            </div>
          ))}
        </div>
      </Reveal>
    </div>
  );
}
