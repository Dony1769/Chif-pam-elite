'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { CsfLogo } from '@/components/csfmmph/ui';
import { TrophyGlyph } from '@/components/csfmmph/TrophyGlyph';
import { markEditionAwardsSeenAction } from '@/app/csfmmph/edition-awards-actions';
import { honourValueLabel, sortHonourItems } from '@/lib/csfmmph/honours';
import { playSfx } from '@/lib/csfmmph/sfx';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import type { EditionAwardsSpotlightState } from '@/server/csfmmph/edition-awards';

const STEP_MS = 620;
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(REDUCED_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};

function useLockedScroll() {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
}

/**
 * Cérémonie d'ouverture de saison : les distinctions de l'édition précédente
 * apparaissent une à une. Non retirable au fond ni à l'Échap : on en sort par
 * « Continuer », ce qui la marque vue pour ce membre.
 */
export function EditionAwardsSpotlight({ state }: { state: EditionAwardsSpotlightState }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted || state.kind !== 'awards') return null;
  return createPortal(<Ceremony state={state} />, document.body);
}

function Ceremony({ state }: { state: Extract<EditionAwardsSpotlightState, { kind: 'awards' }> }) {
  useLockedScroll();
  const router = useRouter();
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const sounded = useRef(false);

  const items = useMemo(() => sortHonourItems(state.awards), [state.awards]);
  const total = items.length;
  const visible = reduced ? total : step;
  const done = visible >= total;

  useEffect(() => {
    if (reduced) return;
    const timers = items.map((_item, index) => window.setTimeout(() => setStep(index + 1), STEP_MS * (index + 1)));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [items, reduced]);

  useEffect(() => {
    if (done && !sounded.current) {
      sounded.current = true;
      playSfx('trophy');
    }
  }, [done]);

  const close = () => {
    if (pending || !done) return;
    start(async () => {
      await markEditionAwardsSeenAction({ editionNo: state.editionNo });
      router.refresh();
    });
  };

  return (
    <div className="csf-spot csf-awards-spot" role="dialog" aria-modal="true" aria-labelledby="csf-awards-title" data-kind="awards">
      <div className="csf-spot__veil" aria-hidden />
      <div className="csf-awards-spot__rays" aria-hidden />
      <div className="csf-spot__curtain" aria-hidden>
        <span /><span /><span /><span />
      </div>

      <div className="csf-spot__panel csf-awards-spot__panel">
        <header className="csf-awards-spot__head">
          <CsfLogo path={state.member.avatarPath} name={state.member.nickname} bucket={CSF_BUCKETS.avatars} size="lg" />
          <div>
            <p className="csf-spot__kicker csf-awards-spot__kicker">
              <Sparkles size={14} aria-hidden /> Cérémonie CSFMMPH · {state.label}
            </p>
            <h2 id="csf-awards-title" className="csf-spot__title csf-awards-spot__title">Ta saison, gravée.</h2>
            <p className="csf-spot__lead">
              {state.member.nickname}, voici ce que tu as accompli la saison dernière.
            </p>
          </div>
        </header>

        <div className="csf-awards-spot__summary">
          <span><b>{state.honours}</b> distinction{state.honours > 1 ? 's' : ''}</span>
          {state.titles > 0 ? <span><b>{state.titles}</b> titre{state.titles > 1 ? 's' : ''}</span> : null}
          <span className="csf-awards-spot__summary-note">Gravé au palmarès · compte pour le Ballon d’Or</span>
        </div>

        <ul className="csf-awards-spot__grid">
          {items.map((item, index) => {
            const value = honourValueLabel(item);
            return (
              <li
                key={`${item.code}-${item.championship ?? 'csfmmph'}-${index}`}
                className={`csf-awards-spot__card${visible > index ? ' is-in' : ''}`}
                style={{ ['--i' as string]: index }}
              >
                <span className="csf-awards-spot__glyph">
                  <TrophyGlyph code={item.code} name={item.name} category={item.category} size={26} />
                </span>
                <span className="csf-awards-spot__label">{item.name}</span>
                <span className="csf-awards-spot__champ">{item.championship ?? 'CSFMMPH'}</span>
                {value ? <b className="csf-awards-spot__value">{value}</b> : null}
              </li>
            );
          })}
        </ul>

        <div className="csf-spot__actions">
          <button
            type="button"
            className="csf-btn csf-btn--primary csf-spot__submit"
            onClick={close}
            disabled={!done || pending}
          >
            {pending ? 'Enregistrement…' : done ? 'Continuer' : 'Cérémonie…'}
          </button>
        </div>
        <p className="csf-spot__foot">
          Ces distinctions sont gravées au palmarès et comptent pour le Ballon d’Or.
        </p>
      </div>
    </div>
  );
}
