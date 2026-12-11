export type CareerChartPoint = {
  seasonId: string;
  label: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  position: number | null;
};

export function CareerChart({ points }: { points: CareerChartPoint[] }) {
  if (points.length === 0) return null;
  const maxPoints = Math.max(...points.map((point) => point.points), 1);
  const maxGoals = Math.max(...points.map((point) => point.goalsFor), 1);

  return (
    <figure className="csf-chart">
      <div className="csf-chart__head">
        <div>
          <div className="csf-kicker">Courbe de carrière</div>
          <h3 className="csf-card-title">Points et buts par saison</h3>
        </div>
        <div className="csf-chart__legend">
          <span><i className="csf-chart__dot csf-chart__dot--gold" /> Points</span>
          <span><i className="csf-chart__dot csf-chart__dot--blue" /> Buts</span>
        </div>
      </div>

      <div className="csf-chart__plot" role="img" aria-label={`Progression par saison : ${points.map((point) => `${point.label}, ${point.points} points, ${point.goalsFor} buts`).join(' ; ')}`}>
        {points.map((point) => (
          <div className="csf-chart__col" key={point.seasonId}>
            <div className="csf-chart__bars">
              <span
                className="csf-chart__bar csf-chart__bar--points"
                style={{ height: `${Math.max(6, Math.round((point.points / maxPoints) * 100))}%` }}
                title={`${point.points} points`}
              />
              <span
                className="csf-chart__bar csf-chart__bar--goals"
                style={{ height: `${Math.max(4, Math.round((point.goalsFor / maxGoals) * 100))}%` }}
                title={`${point.goalsFor} buts`}
              />
            </div>
            <span className="csf-chart__label">{point.label}</span>
            <span className="csf-chart__meta">
              {point.position ? `#${point.position}` : '—'} · {point.wins}V {point.draws}N {point.losses}D
            </span>
          </div>
        ))}
      </div>

      <table className="csf-sr-only">
        <caption>Détail de la progression par saison</caption>
        <thead>
          <tr><th>Saison</th><th>Position</th><th>Joués</th><th>Victoires</th><th>Nuls</th><th>Défaites</th><th>Buts pour</th><th>Buts contre</th><th>Points</th></tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.seasonId}>
              <td>{point.label}</td><td>{point.position ?? '—'}</td><td>{point.played}</td>
              <td>{point.wins}</td><td>{point.draws}</td><td>{point.losses}</td>
              <td>{point.goalsFor}</td><td>{point.goalsAgainst}</td><td>{point.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
