import { csfEmblemMarkup } from './emblem-markup';

export function CsfEmblem({ size = 120, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      className={className}
      style={{ display: 'inline-flex' }}
      dangerouslySetInnerHTML={{ __html: csfEmblemMarkup({ width: size }) }}
    />
  );
}
