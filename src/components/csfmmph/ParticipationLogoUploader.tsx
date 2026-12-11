import { CsfLogo } from '@/components/csfmmph/ui';

export function ParticipationLogoUploader({
  participationId,
  seasonId,
  name,
  currentPath,
}: {
  participationId: string;
  seasonId: string;
  name: string;
  currentPath?: string | null;
}) {
  return (
    <div className="csf-field">
      <div className="csf-row" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <CsfLogo path={currentPath ?? null} name={name} size="lg" />
        <form
          method="post"
          action="/api/csfmmph/participation-logo"
          encType="multipart/form-data"
          className="csf-row"
          style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <input type="hidden" name="participationId" value={participationId} />
          <input type="hidden" name="seasonId" value={seasonId} />
          <label className="csf-sr-only" htmlFor={`logo-${participationId}`}>
            Image du logo de {name}
          </label>
          <input
            className="csf-input"
            id={`logo-${participationId}`}
            type="file"
            name="file"
            accept="image/jpeg,image/png,image/webp"
            required
          />
          <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">
            {currentPath ? 'Remplacer le logo' : 'Envoyer le logo'}
          </button>
        </form>
        {currentPath ? (
          <form method="post" action="/api/csfmmph/participation-logo">
            <input type="hidden" name="participationId" value={participationId} />
            <input type="hidden" name="seasonId" value={seasonId} />
            <input type="hidden" name="intent" value="remove" />
            <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Retirer le logo</button>
          </form>
        ) : null}
      </div>
      <span className="csf-hint">
        JPEG, PNG ou WebP · 2 Mo maximum · s’affiche devant le nom du player dans le classement de ce championnat,
        jamais sur son profil.
      </span>
    </div>
  );
}
