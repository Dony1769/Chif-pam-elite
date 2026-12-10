import { CsfMotionRuntime } from '@/components/csfmmph/Motion';

export default function CsfTemplate({ children }: { children: React.ReactNode }) {
  return (
    <div className="csf-page-enter">
      <CsfMotionRuntime />
      {children}
    </div>
  );
}
