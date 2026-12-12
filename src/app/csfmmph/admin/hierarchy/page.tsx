import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminStar } from '@/components/csfmmph/AdminStar';
import { CsfLogo, Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import type { CsfAdminHierarchyRow } from '@/lib/csfmmph/types';
import { listAdminHierarchy } from '@/server/csfmmph/data';
import { requireCsfStaff } from '@/server/csfmmph/session';

export const metadata: Metadata = {
  title: 'Hiérarchie du conseil · Administration',
  robots: { index: false, follow: false },
};

function AdminNode({ node, level }: { node: CsfAdminHierarchyRow; level: number }) {
  const role = node.role === 'principal' ? 'principal' : 'council';
  const label = node.role === 'principal'
    ? `ADM principal${level === 0 ? ' 1' : ` ${level + 1}`}`
    : 'Membre du conseil';
  return (
    <Link
      href={`/csfmmph/players/${node.community_code}`}
      className={`csf-tree__node csf-tree__node--${role}`}
      aria-label={`${node.nickname} — ${label}`}
    >
      <span className="csf-avatar-badge">
        <CsfLogo path={node.avatar_path} name={node.nickname} size="lg" bucket={CSF_BUCKETS.avatars} />
        <AdminStar role={role} size="md" overlay />
      </span>
      <span className="csf-tree__id">
        <span className="csf-tree__name">{node.nickname}</span>
        <span className="csf-tree__meta">{node.community_code}</span>
      </span>
      <span className="csf-tree__role">{label}</span>
      <span className="csf-tree__since">Depuis le {formatDate(node.granted_at)}</span>
    </Link>
  );
}

export default async function AdminHierarchyPage() {
  await requireCsfStaff();
  const rows = await listAdminHierarchy();

  const children = new Map<string | null, CsfAdminHierarchyRow[]>();
  for (const row of rows) {
    const key = row.mentor_id;
    children.set(key, [...(children.get(key) ?? []), row]);
  }
  const root = (children.get(null) ?? [])[0] ?? rows[0] ?? null;
  const secondLevel = root ? (children.get(root.member_id) ?? []) : [];
  const thirdLevel = secondLevel.flatMap((node) => children.get(node.member_id) ?? []);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Conseil</div>
            <h1 className="csf-h1">Hiérarchie du conseil</h1>
            <p className="csf-small csf-muted">
              Chaque profil est relié à son parrain. L’arbre n’est visible que par les membres du conseil.
            </p>
          </div>
          <Link href="/csfmmph/admin/admins" className="csf-btn csf-btn--ghost">Gérer les rôles</Link>
        </div>
      </section>

      {!root ? (
        <Empty title="Aucun administrateur enregistré.">
          Nommez un premier ADM principal depuis la page Administrateurs.
        </Empty>
      ) : (
        <section className="csf-section" data-csf-tour="admin-hierarchy">
          <SectionHead kicker="Arbre" title="Lignée administrative" />
          <div className="csf-tree">
            <div className="csf-tree__level csf-tree__level--root">
              <AdminNode node={root} level={0} />
            </div>
            {secondLevel.length > 0 ? (
              <div className="csf-tree__level csf-tree__level--second">
                {secondLevel.map((node) => (
                  <AdminNode key={node.assignment_id} node={node} level={1} />
                ))}
              </div>
            ) : null}
            {thirdLevel.length > 0 ? (
              <div className="csf-tree__level csf-tree__level--council">
                {thirdLevel.map((node) => (
                  <AdminNode key={node.assignment_id} node={node} level={2} />
                ))}
              </div>
            ) : null}
          </div>

          <div className="csf-card csf-tree__rules">
            <h3 className="csf-h3">Ce que chacun peut faire</h3>
            <ul className="csf-list">
              <li><b>ADM principal</b> : plein droit sur toute la plateforme — résultats dans n’importe quel championnat, ajout ou retrait de n’importe quel player, logo de n’importe quel participant, nomination des rôles, actualités, Hall of Fame.</li>
              <li><b>Membre du conseil</b> : actualités, candidatures et consultation. Il ne peut ni retirer un player, ni saisir un résultat, sauf si un ADM principal lui délègue un championnat.</li>
              <li><b>ADM de championnat</b> : uniquement les résultats et les clubs de son championnat. La délégation n’est possible qu’à un membre du conseil.</li>
            </ul>
            <p className="csf-small csf-muted">
              Tous les administrateurs restent des players : ils peuvent s’inscrire et concourir dans n’importe quel championnat.
            </p>
          </div>
        </section>
      )}
    </>
  );
}
