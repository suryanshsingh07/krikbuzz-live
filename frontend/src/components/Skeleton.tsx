export function ScoreboardSkeleton() {
  return (
    <section className="scoreboard" aria-label="Loading scoreboard">
      <div className="skel skel-label" />
      <div className="skel skel-score" />
      <div className="over-strip">
        <div className="skel skel-label" style={{ width: 64 }} />
        <div className="over-balls">
          {Array.from({ length: 6 }).map((_, i) => (
            <span key={i} className="skel skel-ball" />
          ))}
        </div>
      </div>
    </section>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skel skel-row" />
      ))}
    </div>
  );
}
