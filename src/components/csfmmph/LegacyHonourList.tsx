import Link from 'next/link';
import { groupLegacyHonours, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';

/**
 * Palmarès historique : une ligne par championnat, le championnat en titre,
 * les distinctions en pastilles avec leur nombre de titres.
 */
export function LegacyHonourList({
  rows,
  showMember = false,
}: {
  rows: LegacyHonour[];
  showMember?: boolean;
}) {
  const groups = groupLegacyHonours(rows, showMember);

  return (
    <div className={`csf-honours${showMember ? ' csf-honours--with-member' : ''}`}>
      {groups.map((group) => {
        const member = group.member;
        const periods = [...new Set(group.honours.map((honour) => honour.period_label).filter(Boolean))] as string[];
        const note = group.honours.find((honour) => honour.note)?.note ?? undefined;
        const href = showMember && member?.community_code
          ? `/csfmmph/players/${member.community_code}`
          : group.championship?.slug
            ? `/csfmmph/championships/${group.championship.slug}`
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
              <b>{group.championship?.name ?? 'Championnat'}</b>
              <span className="csf-honours__tags">
                {group.honours.map((honour) => {
                  const count = Number(honour.titles_count ?? 1);
                  return (
                    <span key={honour.id} className="csf-honours__tag">
                      {honour.trophy?.name ?? 'Distinction'}
                      <span className="csf-honours__count" aria-label={`${count} titre${count > 1 ? 's' : ''}`}>×{count}</span>
                    </span>
                  );
                })}
              </span>
            </span>
            <span className="csf-honours__side">
              {periods.length > 0 ? <small>{periods.join(' · ')}</small> : null}
            </span>
          </>
        );

        if (!href) {
          return <div key={group.key} className="csf-honours__row" title={note}>{content}</div>;
        }
        return (
          <Link key={group.key} href={href} className="csf-honours__row" title={note}>
            {content}
          </Link>
        );
      })}
    </div>
  );
}
