import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { ErrorState } from '../components/ErrorState.tsx';
import { ListSkeleton, ScoreboardSkeleton } from '../components/Skeleton.tsx';
import { ApiError, apiGet } from '../lib/api.ts';
import { MatchSocketClient, type SocketStatus } from '../lib/socket.ts';
import { formatCountdown, formatLocalDateTime } from '../lib/time.ts';
import type { MatchDetailResponse, MatchesResponse, PublicMatch, Scoreboard } from '../lib/types.ts';

interface Props {
  onNavigate: (path: string) => void;
  onSocketStatus: (status: SocketStatus) => void;
}

export function Landing({ onNavigate, onSocketStatus }: Props) {
  const [matches, setMatches] = useState<MatchesResponse | null>(null);
  const [demoBoard, setDemoBoard] = useState<Scoreboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [wakingUp, setWakingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadData = useCallback(async () => {
    const slowTimer = window.setTimeout(() => setWakingUp(true), 2500);
    try {
      const [listData, detailData] = await Promise.all([
        apiGet<MatchesResponse>('/api/matches'),
        apiGet<MatchDetailResponse>('/api/matches/demo'),
      ]);
      setMatches(listData);
      setDemoBoard(detailData.scoreboard);
      setError(null);
      return detailData.scoreboard.lastSeq;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Server is unreachable.');
      return null;
    } finally {
      window.clearTimeout(slowTimer);
      setWakingUp(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let client: MatchSocketClient | null = null;

    void loadData().then((seq) => {
      if (cancelled) return;
      client = new MatchSocketClient({
        matchId: 'demo',
        initialSince: seq ?? 0,
        onStatus: onSocketStatus,
        onBall: () => {
          void apiGet<MatchDetailResponse>('/api/matches/demo')
            .then((d) => setDemoBoard(d.scoreboard))
            .catch(() => undefined);
        },
      });
      client.start();
    });

    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      cancelled = true;
      client?.stop();
      window.clearInterval(tick);
    };
  }, [loadData, onSocketStatus]);

  const emptySlots = demoBoard
    ? Math.max(0, 6 - demoBoard.currentOverBalls.filter((b) => b.legal).length)
    : 6;

  function renderMatchGroup(title: string, items: PublicMatch[], showCountdown: boolean) {
    return (
      <div className="match-group">
        <h2 className="section-title">{title}</h2>
        {items.length === 0 ? (
          <EmptyState message={`No ${title.toLowerCase()} matches right now.`} />
        ) : (
          items.map((m) => (
            <div key={m.id} className="match-row">
              <div>
                <div className="match-row-title">{m.title}</div>
                <div className="match-row-meta">
                  {formatLocalDateTime(m.startsAt)} · {m.oversLimit} overs
                  {showCountdown ? ` · ${formatCountdown(m.startsAt, nowMs)}` : ''}
                </div>
              </div>
              <Button size="sm" onClick={() => onNavigate(`/match/${m.id}`)}>
                Open
              </Button>
            </div>
          ))
        )}
      </div>
    );
  }

  return (
    <main className="page">
      {wakingUp && (
        <div className="banner info" role="status">
          <div>
            <strong>Server is waking up</strong>
            <p>Hold on — loading the live scorebook.</p>
          </div>
        </div>
      )}

      {error && (
        <ErrorState
          title="Could not load live match"
          message={error}
          onRetry={() => void loadData()}
        />
      )}

      {loading && !demoBoard ? (
        <ScoreboardSkeleton />
      ) : demoBoard ? (
        <section className="scoreboard" aria-label="Featured live match">
          <div className="score-meta">
            <span className="match-label">{demoBoard.title}</span>
            <span className="cycle-tag">
              Innings {demoBoard.currentInnings} · Over {demoBoard.currentOver}
            </span>
          </div>

          <div className="score-row">
            <div className="score-big" aria-live="polite" aria-atomic="true">
              {demoBoard.runs}/{demoBoard.wickets}
            </div>
            <div className="score-side">
              <span className="score-overs">{demoBoard.overs} ov</span>
              <span className="score-rr">
                {demoBoard.battingTeam} · CRR {demoBoard.runRate.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="over-strip" aria-label={`Over ${demoBoard.currentOver} balls`}>
            <span className="over-strip-label">Over {demoBoard.currentOver}</span>
            <div className="over-balls">
              {demoBoard.currentOverBalls.map((chip) => (
                <span key={chip.seq} className={`ball-stamp ${chip.kind}`}>
                  {chip.label}
                </span>
              ))}
              {Array.from({ length: emptySlots }).map((_, idx) => (
                <span key={`empty-${idx}`} className="ball-stamp empty" aria-hidden="true" />
              ))}
            </div>
          </div>

          <div style={{ marginTop: 20 }}>
            <Button variant="primary" onClick={() => onNavigate('/match/demo')}>
              Open live match
            </Button>
          </div>
        </section>
      ) : null}

      <section className="capabilities" aria-label="What you can do">
        <div className="cap-item">
          <strong>Predict the next over</strong>
          <span>Pick 0-5, 6-10, or 11+ before ball 1 and climb the live board.</span>
        </div>
        <div className="cap-item">
          <strong>Chat with fans</strong>
          <span>Realtime match room with fast moderation and rate limits.</span>
        </div>
        <div className="cap-item">
          <strong>Ask the match</strong>
          <span>Instant answers pulled strictly from the ball-by-ball scorebook.</span>
        </div>
      </section>

      <section className="matches-block" aria-label="Match schedule">
        {loading && !matches ? (
          <ListSkeleton rows={4} />
        ) : matches ? (
          <>
            {renderMatchGroup('Live', matches.live, false)}
            {renderMatchGroup('Upcoming', matches.upcoming, true)}
            {renderMatchGroup('Completed', matches.completed, false)}
          </>
        ) : null}
      </section>
    </main>
  );
}
