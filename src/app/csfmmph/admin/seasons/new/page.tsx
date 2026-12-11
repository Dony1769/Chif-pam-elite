import { redirect } from 'next/navigation';

export default function LegacyAdminRedirect() {
  redirect('/csfmmph/admin/season');
}
