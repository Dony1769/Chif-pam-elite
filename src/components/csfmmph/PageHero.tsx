import Link from 'next/link';
import { CsfEmblem } from './CsfEmblem';

export type CsfCrumb = {
  href?: string;
  label: string;
};

export function Breadcrumbs({ items }: { items: CsfCrumb[] }) {
  return (
    <nav className="csf-breadcrumbs" aria-label="Fil d’Ariane">
      <Link href="/csfmmph">CSFMMPH</Link>
      {items.map((item, index) => (
        <span key={`${item.label}-${index}`} className="csf-breadcrumbs__item">
          <span className="csf-breadcrumbs__sep" aria-hidden>›</span>
          {item.href ? (
            <Link href={item.href}>{item.label}</Link>
          ) : (
            <span aria-current="page">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function PageHero({
  eyebrow,
  title,
  description,
  actions,
  aside,
  breadcrumbs,
  children,
  emblem = true,
  variant = 'default',
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  breadcrumbs?: CsfCrumb[];
  children?: React.ReactNode;
  emblem?: boolean;
  variant?: 'default' | 'archive' | 'auth';
}) {
  return (
    <section className={`csf-page-hero csf-page-hero--${variant}`} data-reveal="up">
      <div className="csf-page-hero__aura" aria-hidden />
      {emblem ? (
        <div className="csf-page-hero__emblem" aria-hidden>
          <CsfEmblem size={220} />
        </div>
      ) : null}
      <div className="csf-page-hero__body">
        {breadcrumbs?.length ? <Breadcrumbs items={breadcrumbs} /> : null}
        <div className="csf-kicker" data-decode>{eyebrow}</div>
        <span className="csf-rule" data-rule aria-hidden />
        <h1 className="csf-h1" data-mask>{title}</h1>
        {description ? <p className="csf-lead">{description}</p> : null}
        {actions ? <div className="csf-actions">{actions}</div> : null}
        {children}
      </div>
      {aside ? <div className="csf-page-hero__aside">{aside}</div> : null}
    </section>
  );
}
