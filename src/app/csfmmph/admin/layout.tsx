import { redirect } from 'next/navigation';
import { AdminNav } from '@/components/csfmmph/admin/AdminNav';
import { ApplicationAlerts } from '@/components/csfmmph/admin/ApplicationAlerts';
import { getCsfSession } from '@/server/csfmmph/session';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getCsfSession();
  if (!session) redirect('/csfmmph/login');
  const hasAccess = session.isStaff || session.championshipIds.length > 0;

  return (
    <div className="csf-admin-shell" data-density="compact">
      {hasAccess ? (
        <AdminNav
          isPrincipal={session.isPrincipal}
          isCouncil={session.isCouncil}
          hasChampionship={session.championshipIds.length > 0}
        />
      ) : null}
      {session.isPrincipal ? <ApplicationAlerts /> : null}
      <div className="csf-page-enter">{children}</div>
    </div>
  );
}
