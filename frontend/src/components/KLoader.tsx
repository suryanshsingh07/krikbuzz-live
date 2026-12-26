interface Props {
  label?: string;
  compact?: boolean;
}

export function KLoader({ label = 'Loading...', compact = false }: Props) {
  return (
    <div className={`kloader ${compact ? 'kloader-compact' : ''}`} role="status" aria-live="polite">
      <div className="kloader-emblem">
        <img src="/favicon.png" alt="" className="kloader-img light-only" />
        <img src="/favicon-dark.png" alt="" className="kloader-img dark-only" />
        <span className="kloader-ring" aria-hidden="true">
          <span className="kloader-ball" />
        </span>
      </div>
      {label && <span className="kloader-label num">{label}</span>}
      <div className="kloader-track" aria-hidden="true">
        <div className="kloader-sweep" />
      </div>
    </div>
  );
}
