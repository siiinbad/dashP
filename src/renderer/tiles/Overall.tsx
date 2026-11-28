export function Overall({ value }: { value: number | null }) {
  return (
    <div className="tile-overall">
      <span className="tile-label">OVERALL PROGRESS</span>
      <div className="tile-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="43" className="tile-ring-track" />
          <circle
            cx="50"
            cy="50"
            r="43"
            className="tile-ring-value"
            pathLength="100"
            strokeDasharray={`${value ?? 0} 100`}
          />
        </svg>
        <strong>{value === null ? "—" : `${Math.round(value)}%`}</strong>
      </div>
      <small>
        {value === null ? "No tasks yet" : "Your recorded progress"}
      </small>
    </div>
  );
}
