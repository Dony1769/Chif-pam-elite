export default function CsfLoading() {
  return (
    <div className="csf-loading" aria-busy="true" aria-live="polite">
      <div className="csf-route-progress" aria-hidden />
      <div className="csf-loading__inner">
        <div className="csf-skeleton csf-skeleton--kicker" />
        <div className="csf-skeleton csf-skeleton--title" />
        <div className="csf-skeleton csf-skeleton--line" />
        <div className="csf-skeleton-grid">
          <div className="csf-skeleton csf-skeleton--card" />
          <div className="csf-skeleton csf-skeleton--card" />
          <div className="csf-skeleton csf-skeleton--card" />
        </div>
      </div>
      <span className="csf-sr-only">Chargement de la CSFMMPH…</span>
    </div>
  );
}
