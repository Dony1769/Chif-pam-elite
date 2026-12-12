import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';

type AuthShellProps = {
  aside: {
    kicker: string;
    title: string;
    lead: string;
    quote: string;
    bullets: string[];
  };
  card: {
    kicker: string;
    title: string;
    subtitle?: string;
  };
  children: React.ReactNode;
  footer?: React.ReactNode;
};

export function AuthShell({ aside, card, children, footer }: AuthShellProps) {
  return (
    <section className="csf-auth-shell" data-csf-tour="auth-form">
      <aside className="csf-auth-aside">
        <div className="csf-auth-aside__seal" aria-hidden>
          <CsfEmblem size={96} />
        </div>
        <div className="csf-kicker">{aside.kicker}</div>
        <h1 className="csf-h1">{aside.title}</h1>
        <p className="csf-lead">{aside.lead}</p>
        <blockquote className="csf-auth-quote">{aside.quote}</blockquote>
        <ul className="csf-auth-list">
          {aside.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>
      </aside>

      <div className="csf-auth-card">
        <div className="csf-auth-card__head">
          <div className="csf-kicker">{card.kicker}</div>
          <h2 className="csf-h2">{card.title}</h2>
          {card.subtitle ? <p className="csf-small csf-muted">{card.subtitle}</p> : null}
        </div>
        {children}
        {footer ? <div className="csf-auth-card__foot">{footer}</div> : null}
      </div>
    </section>
  );
}
