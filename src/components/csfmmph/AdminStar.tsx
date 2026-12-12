import type { CsfAdminBadge } from '@/lib/csfmmph/types';

const LABELS: Record<CsfAdminBadge, string> = {
  principal: 'ADM principal',
  council: 'Membre du conseil',
};

export function AdminStar({
  role,
  size = 'md',
  overlay = false,
}: {
  role: CsfAdminBadge | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  overlay?: boolean;
}) {
  if (!role) return null;
  const label = LABELS[role];
  return (
    <span
      className={`csf-star csf-star--${role} csf-star--${size}${overlay ? ' csf-star--overlay' : ''}`}
      title={label}
      aria-label={label}
      role="img"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 2.4l2.96 6.02 6.64.93-4.8 4.68 1.13 6.61L12 17.5l-5.93 3.14 1.13-6.61-4.8-4.68 6.64-.93z" />
      </svg>
    </span>
  );
}
