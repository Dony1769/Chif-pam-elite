export default function CsfAdminLoading() {
  return (
    <div className="csf-loading" aria-busy="true" aria-live="polite">
      <div className="csf-route-progress" aria-hidden />
      <div className="csf-loading__inner">
        <div className="csf-skeleton csf-skeleton--kicker" />
        <div className="csf-skeleton csf-skeleton--title" />
        <div className="csf-card csf-skeleton-table">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="csf-skeleton csf-skeleton--row" />
          ))}
        </div>
      </div>
      <span className="csf-sr-only">Chargement de la direction…</span>
    </div>
  );
}
