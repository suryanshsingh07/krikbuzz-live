import { ArrowRight, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { KLoader } from '../components/KLoader.tsx';
import { useToast } from '../components/Toast.tsx';
import { ApiError, apiGet } from '../lib/api.ts';
import type { SocketStatus } from '../lib/socket.ts';
import { formatCountdown, formatLocalDateTime } from '../lib/time.ts';
import type { LiveFeedMatch, LiveFeedResponse, MatchesResponse } from '../lib/types.ts';

interface Props {
  onNavigate: (path: string) => void;
  onSocketStatus: (status: SocketStatus) => void;
}

function formatScoreLine(s: { inning: string; r: number; w: number; o: number }): string {
  return `${s.r}/${s.w} (${s.o} ov)`;
}

export function Landing({ onNavigate, onSocketStatus }: Props) {
  const [feed, setFeed] = useState<LiveFeedResponse | null>(null);
  const [serverMatches, setServerMatches] = useState<MatchesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [wakingUp, setWakingUp] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const { showToast } = useToast();

  const loadData = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      const slowTimer = window.setTimeout(() => setWakingUp(true), 2500);
      try {
        const [feedData, listData] = await Promise.all([
          apiGet<LiveFeedResponse>('/api/matches/live-feed'),
          apiGet<MatchesResponse>('/api/matches').catch(() => null),
        ]);
        setFeed(feedData);
        if (listData) setServerMatches(listData);
        // Server is reachable and healthy — show Live even if optional CRICKET_API_KEY isn't set yet.
        onSocketStatus('live');
        if (manual) {
          showToast('Match feed refreshed.', 'success', 2500);
        }
      } catch (err) {
        onSocketStatus('offline');
        const msg = err instanceof ApiError ? err.message : 'Unable to reach match service right now.';
        showToast(msg, 'error');
      } finally {
        window.clearTimeout(slowTimer);
        setWakingUp(false);
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onSocketStatus, showToast]
  );

  useEffect(() => {
    void loadData(false);
    const poll = window.setInterval(() => {
      void loadData(false);
    }, 60_000);
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [loadData]);

  function renderRealMatchCard(m: LiveFeedMatch) {
    return (
      <article key={m.id} className="real-match-card">
        <div className="real-match-head">
          <div className="real-match-badges">
            {m.state === 'live' && (
              <span className="status-tag-inline">
                <span className="mini-dot live-dot" aria-hidden="true" />
                LIVE
              </span>
            )}
            {m.state === 'upcoming' && (
              <span className="status-tag-inline upcoming-tag">UPCOMING</span>
            )}
            {m.state === 'completed' && (
              <span className="status-tag-inline completed-tag">RESULT</span>
            )}
            {m.matchType && <span className="cycle-tag">{m.matchType}</span>}
          </div>
          {m.state === 'upcoming' && m.dateTimeGMT && (
            <span className="real-countdown num">{formatCountdown(m.dateTimeGMT, nowMs)}</span>
          )}
        </div>

        <h3 className="real-match-title">{m.name}</h3>

        {m.score.length > 0 ? (
          <div className="real-scores">
            {m.score.map((s, idx) => (
              <div key={`${m.id}-s-${idx}`} className="real-score-row">
                <span className="real-score-inn">{s.inning}</span>
                <span className="real-score-val num">{formatScoreLine(s)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="real-match-status">
            {m.state === 'upcoming'
              ? m.dateTimeGMT
                ? `Starts ${formatLocalDateTime(m.dateTimeGMT)}`
                : 'Schedule time TBA'
              : 'Scorecard pending.'}
          </p>
        )}

        <p className="real-match-meta">
          {m.status && <span>{m.status}</span>}
          {m.venue && <span>{m.status ? ` · ${m.venue}` : m.venue}</span>}
        </p>
      </article>
    );
  }

  function renderRealSection(
    title: string,
    items: LiveFeedMatch[],
    emptyText: string
  ) {
    return (
      <section className="match-group" aria-label={title}>
        <div className="group-header">
          <h2 className="section-title group-title">{title}</h2>
          <span className="group-count num">{items.length}</span>
        </div>
        {items.length === 0 ? (
          <EmptyState message={emptyText} />
        ) : (
          <div className="real-grid">{items.map(renderRealMatchCard)}</div>
        )}
      </section>
    );
  }

  const demoMatch = serverMatches?.matches.find((m) => m.id === 'demo') ?? null;

  return (
    <main className="page landing-page">
      {wakingUp && (
        <div className="banner info" role="status">
          <div>
            <strong>Server is waking up</strong>
            <p>Connecting to the live match service — this only takes a few seconds.</p>
          </div>
        </div>
      )}

      <section className="landing-board" aria-label="Real-world cricket matches">
        <div className="landing-board-top">
          <div className="board-meta-left">
            <span className="status-tag-inline">
              <span className="mini-dot live-dot" aria-hidden="true" />
              REAL-WORLD CRICKET
            </span>
            <span className="match-label">Live, Upcoming &amp; Completed Matches</span>
          </div>
          <Button
            size="sm"
            loading={refreshing}
            onClick={() => void loadData(true)}
            aria-label="Refresh matches"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <RefreshCw size={14} aria-hidden="true" />
              Refresh
            </span>
          </Button>
        </div>

        {loading && !feed ? (
          <KLoader label="Loading live matches..." />
        ) : feed && !feed.configured ? (
          <div className="landing-offline-board">
            <h2 className="auth-title" style={{ fontSize: '1.75rem', marginBottom: 8 }}>
              No real-world matches connected yet
            </h2>
            <p className="panel-note" style={{ marginBottom: 12 }}>
              We don&apos;t display fake matches as real ones. Live, upcoming, and completed international/league
              scores appear here automatically once a free CricketData API key (<code>CRICKET_API_KEY</code>) is set
              on the server.
            </p>
            <p className="panel-note" style={{ marginBottom: 0 }}>
              Refreshed: {formatLocalDateTime(feed.fetchedAt)}
            </p>
          </div>
        ) : feed ? (
          <>
            {feed.message && (
              <p className="panel-note" style={{ marginBottom: 16 }}>
                {feed.message}
              </p>
            )}
            {renderRealSection(
              'Live Now',
              feed.live,
              'No real-world cricket match is currently live right now.'
            )}
            {renderRealSection(
              'Upcoming Matches',
              feed.upcoming,
              'No upcoming matches listed right now.'
            )}
            {renderRealSection(
              'Previous Results',
              feed.completed,
              'No completed match results returned right now.'
            )}
          </>
        ) : (
          <EmptyState message="Unable to load live matches right now. Try Refresh." />
        )}
      </section>

      <section className="capabilities" aria-label="Match centre features">
        <div className="cap-item">
          <span className="cap-num num">01</span>
          <strong>Predict the next over</strong>
          <span>Pick 0-5, 6-10, or 11+ before ball 1 and climb the live board.</span>
        </div>
        <div className="cap-item">
          <span className="cap-num num">02</span>
          <strong>Chat with fans</strong>
          <span>Realtime match room with English, Hindi, and Hinglish moderation.</span>
        </div>
        <div className="cap-item">
          <span className="cap-num num">03</span>
          <strong>Ask the match</strong>
          <span>Instant answers pulled strictly from the ball-by-ball scorebook.</span>
        </div>
      </section>

      <section className="matches-block" aria-label="Interactive ball-by-ball demo room">
        <div className="demo-strip">
          <div>
            <span className="cycle-tag">INTERACTIVE PRACTICE ROOM · SIMULATED FEED</span>
            <h2 className="match-row-title" style={{ margin: '4px 0 2px', fontSize: '1.15rem' }}>
              {demoMatch ? demoMatch.title : 'Coastal Strikers vs Highland Rovers'}
            </h2>
            <p className="panel-note" style={{ margin: 0 }}>
              Want to test ball-by-ball WebSocket updates, over predictions, fan chat, and Ask the Match?
              Open the dedicated simulated T20 room (clearly separated from real-world scores).
            </p>
          </div>
          <Button variant="primary" className="landing-cta" onClick={() => onNavigate('/match/demo')}>
            <span>Open demo room</span>
            <ArrowRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </section>
    </main>
  );
}
