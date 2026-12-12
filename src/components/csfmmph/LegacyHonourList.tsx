import Link from 'next/link';
import type { LegacyHonour } from '@/lib/csfmmph/legacy-honours';

/**
 * Palmarès historique en lignes compactes : le championnat porte l'information
 * principale, la distinction la précise, le compteur affiche les répétitions.
 */
export function LegacyHonourList({
  rows,
  showMember = false,
}: {
  rows: LegacyHonour[];
  showMember?: boolean;
}) {
  return (
    <div className={`csf-honours${showMember ? ' csf-honours--with-member' : ''}`}>
      {rows.map((honour) => {
        const member = honour.member;
        const count = Number(honour.titles_count ?? 1);
        const href = showMember && member?.community_code
          ? `/csfmmph/players/${member.community_code}`
          : honour.championship?.slug
            ? `/csfmmph/championships/${honour.championship.slug}`
            : undefined;

        const content = (
          <>
            {showMember ? (
              <span className="csf-honours__who">
                <b>{member?.nickname ?? 'Player'}</b>
                <small>{member?.community_code ?? ''}</small>
              </span>
            ) : null}
            <span className="csf-honours__what">
              <b>{honour.championship?.name ?? 'Championnat'}</b>
              <small>{honour.trophy?.name ?? 'Distinction'}</small>
            </span>
            <span className="csf-honours__side">
              {honour.period_label ? <small>{honour.period_label}</small> : null}
              <span className="csf-honours__count" aria-label={`${count} titre${count > 1 ? 's' : ''}`}>×{count}</span>
            </span>
          </>
        );

        if (!href) {
          return <div key={honour.id} className="csf-honours__row" title={honour.note ?? undefined}>{content}</div>;
        }
        return (
          <Link key={honour.id} href={href} className="csf-honours__row" title={honour.note ?? undefined}>
            {content}
          </Link>
        );
      })}
    </div>
  );
}
