import { ArrowRight, History as HistoryIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { KLoader } from '../components/KLoader.tsx';
import { apiGet } from '../lib/api.ts';
import { formatLocalDateTime } from '../lib/time.ts';
import type { LiveFeedMatch, LiveFeedResponse, MatchesResponse, PublicMatch } from '../lib/types.ts';

interface Props {
  onNavigate: (path: string) => void;
}

export function History({ onNavigate }: Props) {
  const [loading, setLoading] = useState(true);
  const [realCompleted, setRealCompleted] = useState<LiveFeedMatch[]>([]);
  const [dbCompleted, setDbCompleted] = useState<PublicMatch[]>([]);
  const [selectedReal, setSelectedReal] = useState<LiveFeedMatch | null>(null);
  const [feedMessage, setFeedMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiGet<LiveFeedResponse>('/api/matches/live-feed').catch(() => null),
      apiGet<MatchesResponse>('/api/matches').catch(() => null),
    ])
      .then(([feed, db]) => {
        if (feed) {
          setRealCompleted(feed.completed);
          if (!feed.configured) setFeedMessage(feed.message);
        }
        if (db) {
          setDbCompleted(db.completed);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="page">
      <div className="score-meta" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <HistoryIcon size={22} color="#0F4D3A" />
          <h1 className="brand" style={{ fontSize: '1.8rem' }}>Previous Matches</h1>
        </div>
        <Button size="sm" onClick={() => onNavigate('/')}>
          Back to live
        </Button>
      </div>

      {loading ? (
        <KLoader label="Loading match history..." />
      ) : (
        <>
          <section className="match-group" aria-label="Completed real-world matches">
            <div className="group-header">
              <h2 className="section-title group-title">Real-World Results</h2>
              <span className="group-count num">{realCompleted.length}</span>
            </div>
            {realCompleted.length === 0 ? (
              <EmptyState message={feedMessage ?? 'No completed real-world match results returned yet.'} />
            ) : (
              <div className="real-grid">
                {realCompleted.map((m) => (
                  <article
                    key={m.id}
                    className="real-match-card clickable-card"
                    onClick={() => setSelectedReal(m)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedReal(m);
                    }}
                  >
                    <div className="real-match-head">
                      <span className="status-tag-inline completed-tag">RESULT</span>
                      {m.matchType && <span className="cycle-tag">{m.matchType}</span>}
                    </div>
                    <h3 className="real-match-title">{m.name}</h3>
                    {m.score.length > 0 && (
                      <div className="real-scores">
                        {m.score.map((s, idx) => (
                          <div key={idx} className="real-score-row">
                            <span className="real-score-inn">{s.inning}</span>
                            <span className="real-score-val num">
                              {s.r}/{s.w} ({s.o} ov)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="real-match-meta">{m.status}</p>
                    <span className="link-btn" style={{ fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 6 }}>
                      View details <ArrowRight size={14} />
                    </span>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="match-group" aria-label="Completed match centre matches">
            <div className="group-header">
              <h2 className="section-title group-title">Match Centre Archive</h2>
              <span className="group-count num">{dbCompleted.length}</span>
            </div>
            {dbCompleted.length === 0 ? (
              <EmptyState message="No completed match-centre games archived yet. Open the live demo room to explore full scorecards." />
            ) : (
              dbCompleted.map((m) => (
                <div key={m.id} className="match-row">
                  <div>
                    <div className="match-row-title">{m.title}</div>
                    <div className="match-row-meta">
                      {m.status.toUpperCase()} · {formatLocalDateTime(m.startsAt)} · {m.oversLimit} overs
                    </div>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => onNavigate(`/match/${m.id}`)}>
                    Full Scorecard
                  </Button>
                </div>
              ))
            )}
          </section>
        </>
      )}

      {/* Detailed Real-World Match Modal */}
      {selectedReal && (
        <div
          className="bug-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={selectedReal.name}
          onClick={() => setSelectedReal(null)}
        >
          <div className="bug-modal" style={{ borderTopColor: '#0F4D3A' }} onClick={(e) => e.stopPropagation()}>
            <div className="bug-modal-head">
              <div>
                <span className="status-tag-inline completed-tag" style={{ marginBottom: 4 }}>
                  {selectedReal.matchType || 'RESULT'}
                </span>
                <h2 className="real-match-title" style={{ margin: '4px 0 0' }}>
                  {selectedReal.name}
                </h2>
              </div>
              <button type="button" className="toast-close" onClick={() => setSelectedReal(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            {selectedReal.score.length > 0 ? (
              <div className="real-scores" style={{ marginBottom: 12 }}>
                {selectedReal.score.map((s, idx) => (
                  <div key={idx} className="real-score-row" style={{ padding: '6px 0' }}>
                    <span className="real-score-inn" style={{ color: 'var(--ink)', fontWeight: 600 }}>
                      {s.inning}
                    </span>
                    <span className="real-score-val num" style={{ fontSize: '1.35rem' }}>
                      {s.r}/{s.w} ({s.o} ov)
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState message="Detailed innings score not provided by feed." />
            )}

            <p className="locked-note" style={{ marginBottom: 10 }}>
              {selectedReal.status}
            </p>
            {selectedReal.venue && (
              <p className="panel-note" style={{ marginBottom: 4 }}>
                <strong>Venue:</strong> {selectedReal.venue}
              </p>
            )}
            {selectedReal.dateTimeGMT && (
              <p className="panel-note" style={{ marginBottom: 12 }}>
                <strong>Date:</strong> {formatLocalDateTime(selectedReal.dateTimeGMT)}
              </p>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="primary" onClick={() => setSelectedReal(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
