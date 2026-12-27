import Link from 'next/link';
import { ChampionshipTrophy } from '@/components/csfmmph/ChampionshipTrophy';
import { TrophyGlyph } from '@/components/csfmmph/TrophyGlyph';
import type { CabinetEntry } from '@/lib/csfmmph/cabinet';

const KIND_LABEL: Record<string, string> = {
  league: 'Championnat',
  cup: 'Coupe',
  special: 'Compétition internationale',
  group: 'Phase de groupes',
  knockout: 'Phase finale',
  global: 'CSFMMPH',
};

function metaFor(entry: CabinetEntry): string | null {
  const parts: string[] = [];
  if (entry.seasons.length > 0) {
    parts.push(`Saison${entry.seasons.length > 1 ? 's' : ''} ${entry.seasons.join(' · ')}`);
  }
  if (entry.periods.length > 0) parts.push(`Période ${entry.periods.join(' · ')}`);
  return parts.length > 0 ? parts.join(' — ') : null;
}

/**
 * Vitrine du palmarès : une armoire par championnat, chacune avec son propre
 * trophée. Le trophée ne tourne pas ; c'est la lumière du socle et l'apparition
 * décalée des pièces qui donnent vie à l'ensemble.
 */
export function TrophyCabinet({ entries }: { entries: CabinetEntry[] }) {
  return (
    <div className="csf-showcase">
      {entries.map((entry) => {
        const meta = metaFor(entry);
        const href = entry.championship.slug ? `/csfmmph/championships/${entry.championship.slug}` : null;
        const title = (
          <h3 className="csf-showcase__name">
            {href ? <Link href={href}>{entry.championship.name}</Link> : entry.championship.name}
          </h3>
        );

        return (
          <article key={entry.key} className="csf-showcase__case">
            <div className="csf-showcase__pedestal">
              <span className="csf-showcase__halo" aria-hidden />
              <ChampionshipTrophy
                championship={entry.championship}
                size={66}
                label={`Trophée ${entry.championship.name}`}
              />
              {entry.titles > 0 ? (
                <>
                  <span className="csf-showcase__crown" aria-hidden>
                    <TrophyGlyph name="Champion" size={14} />
                  </span>
                  <span className="csf-showcase__tally" aria-label={`${entry.titles} titre${entry.titles > 1 ? 's' : ''}`}>
                    ×{entry.titles}
                  </span>
                </>
              ) : null}
            </div>
            <div className="csf-showcase__body">
              <span className="csf-showcase__kicker">
                {KIND_LABEL[entry.championship.kind ?? ''] ?? 'Compétition'}
              </span>
              {title}
              <ul className="csf-showcase__chips">
                {entry.distinctions.map((distinction) => (
                  <li
                    key={distinction.name}
                    className={`csf-showcase__chip${distinction.historic ? ' is-historic' : ''}`}
                    title={distinction.historic ? 'Titre antérieur à la plateforme' : undefined}
                  >
                    <TrophyGlyph name={distinction.name} size={12} />
                    {distinction.name}
                    <b>×{distinction.count}</b>
                  </li>
                ))}
              </ul>
              {meta ? <span className="csf-showcase__meta">{meta}</span> : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
