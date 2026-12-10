export default function CsfLoading() {
  return (
    <div className="csf-loading" aria-busy="true" aria-live="polite">
      <div className="csf-skeleton csf-skeleton--hero" />
      <div className="csf-skeleton-grid">
        <div className="csf-skeleton csf-skeleton--card" />
        <div className="csf-skeleton csf-skeleton--card" />
        <div className="csf-skeleton csf-skeleton--card" />
      </div>
      <span className="csf-sr-only">Chargement de la CSFMMPH…</span>
    </div>
  );
}
