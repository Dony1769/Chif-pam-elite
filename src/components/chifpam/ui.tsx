'use client';

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';

export function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    observer.observe(node);
    // Filet de sécurité : un observateur qui ne se déclenche pas ne doit
    // jamais laisser un bloc invisible.
    const fallback = window.setTimeout(() => setShown(true), 3500);
    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`cpn-reveal ${shown ? 'is-in' : ''} ${className}`}
      style={{ animationDelay: `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}

export function AnimatedNumber({
  value,
  duration = 900,
  suffix = '',
  className = '',
}: {
  value: number;
  duration?: number;
  suffix?: string;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);
  const previous = useRef(0);

  useEffect(() => {
    const from = previous.current;
    const to = Number.isFinite(value) ? value : 0;
    previous.current = to;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(to);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (to - from) * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return (
    <span className={className}>
      {Math.round(display).toLocaleString('fr-FR')}
      {suffix}
    </span>
  );
}

export function SectionHeading({
  kicker,
  title,
  action,
}: {
  kicker?: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        {kicker ? <p className="cpn-kicker cpn-kicker--accent mb-1.5">{kicker}</p> : null}
        <h2 className="cpn-h2">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function ChapterHeading({
  index,
  kicker,
  title,
  description,
  action,
}: {
  index: string;
  kicker?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="cpn-chapter">
      <div className="cpn-chapter__rail" aria-hidden="true">
        <span>{index}</span>
        <span className="cpn-chapter__line" />
      </div>
      <div className="cpn-chapter__row">
        <div className="min-w-0">
          {kicker ? <p className="cpn-kicker cpn-kicker--accent mb-1.5">{kicker}</p> : null}
          <h2 className="cpn-h2">{title}</h2>
          {description ? <p className="cpn-chapter__desc">{description}</p> : null}
        </div>
        {action ? <div className="cpn-chapter__action">{action}</div> : null}
      </div>
    </div>
  );
}

export function Pill({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'accent' | 'gold' }) {
  const cls = tone === 'accent' ? 'cpn-pill cpn-pill--accent' : tone === 'gold' ? 'cpn-pill cpn-pill--gold' : 'cpn-pill';
  return <span className={cls}>{children}</span>;
}

export function Stat({ label, value, hint, suffix }: { label: string; value: number | string; hint?: string; suffix?: string }) {
  return (
    <div className="cpn-stat">
      <span className="cpn-stat__label">{label}</span>
      <span className="cpn-stat__value">
        {typeof value === 'number' ? <AnimatedNumber value={value} suffix={suffix} /> : value}
      </span>
      {hint ? <span className="cpn-stat__hint">{hint}</span> : null}
    </div>
  );
}

export function Progress({ value, max = 100 }: { value: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <div className="cpn-progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="cpn-progress__bar" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="cpn-card">
      <div className="cpn-card__pad text-center">
        <p className="cpn-h3">{title}</p>
        <p className="cpn-small mx-auto mt-2 max-w-sm">{text}</p>
        {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
      </div>
    </div>
  );
}
