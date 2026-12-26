import { ArrowRight } from 'lucide-react';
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

  function renderMatchGroup(title: string, items: PublicMatch[], showCountdown: boolean, accent?: 'live' | 'upcoming') {
    return (
      <div className="match-group">
        <div className="group-header">
          <h2 className="section-title group-title">{title}</h2>
          <span className="group-count num">{items.length}</span>
        </div>
        {items.length === 0 ? (
          <EmptyState message={`No ${title.toLowerCase()} matches scheduled.`} />
        ) : (
          items.map((m) => (
            <div key={m.id} className="match-row">
              <div className="match-row-info">
                <div className="match-row-head">
                  {accent === 'live' && <span className="mini-dot live-dot" aria-hidden="true" />}
                  <span className="match-row-title">{m.title}</span>
                </div>
                <div className="match-row-meta">
                  {formatLocalDateTime(m.startsAt)} · {m.oversLimit} overs
                  {showCountdown ? ` · ${formatCountdown(m.startsAt, nowMs)}` : ''}
                </div>
              </div>
              <Button size="sm" variant={accent === 'live' ? 'primary' : 'default'} onClick={() => onNavigate(`/match/${m.id}`)}>
                {accent === 'live' ? 'Watch' : 'Open'}
              </Button>
            </div>
          ))
        )}
      </div>
    );
  }

  return (
    <main className="page landing-page">
      {wakingUp && (
        <div className="banner info" role="status">
          <div>
            <strong>Server is waking up</strong>
            <p>Connecting to the live scorebook — this only takes a few seconds.</p>
          </div>
        </div>
      )}

      {error && demoBoard && (
        <ErrorState
          title="Live updates paused"
          message="We're having trouble refreshing the latest ball. Showing the last known score."
          onRetry={() => void loadData()}
        />
      )}

      <section className="landing-board" aria-label="Featured live match">
        {loading && !demoBoard ? (
          <ScoreboardSkeleton />
        ) : demoBoard ? (
          <>
            <div className="landing-board-top">
              <div className="board-meta-left">
                <span className="status-tag-inline">
                  <span className="mini-dot live-dot" aria-hidden="true" />
                  LIVE T20
                </span>
                <span className="match-label">{demoBoard.title}</span>
              </div>
              <span className="cycle-tag">
                Innings {demoBoard.currentInnings} · Loop {demoBoard.cycle}
              </span>
            </div>

            <div className="landing-score-grid">
              <div>
                <div className="batting-team-name">{demoBoard.battingTeam}</div>
                <div className="score-row">
                  <div className="score-big" aria-live="polite" aria-atomic="true">
                    {demoBoard.runs}/{demoBoard.wickets}
                  </div>
                  <div className="score-side">
                    <span className="score-overs">{demoBoard.overs} ov</span>
                    <span className="score-rr">
                      CRR {demoBoard.runRate.toFixed(2)}
                      {demoBoard.requiredRate !== null ? ` · RRR ${demoBoard.requiredRate.toFixed(2)}` : ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className="landing-cta-col">
                <Button variant="primary" className="landing-cta" onClick={() => onNavigate('/match/demo')}>
                  <span>Open live match</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Button>
                <span className="cta-caption">No login needed to watch live.</span>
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
          </>
        ) : (
          <div className="landing-offline-board">
            <div className="landing-board-top">
              <span className="status-tag-inline offline-tag">MATCH STANDBY</span>
              <span className="match-label">Coastal Strikers vs Highland Rovers</span>
            </div>
            <div className="landing-score-grid">
              <div>
                <div className="score-big num">—/—</div>
                <p className="panel-note" style={{ marginTop: 8, marginBottom: 0 }}>
                  Live scorebook is temporarily unavailable. We&apos;ll resume automatically once connected.
                </p>
              </div>
              <div className="landing-cta-col">
                <div className="notfound-actions" style={{ marginTop: 0 }}>
                  <Button onClick={() => void loadData()}>Retry</Button>
                  <Button variant="primary" className="landing-cta" onClick={() => onNavigate('/match/demo')}>
                    <span>Open live match</span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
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

      <section className="matches-block" aria-label="Match schedule">
        {loading && !matches ? (
          <ListSkeleton rows={4} />
        ) : matches ? (
          <div className="schedule-grid">
            {renderMatchGroup('Live', matches.live, false, 'live')}
            {renderMatchGroup('Upcoming', matches.upcoming, true, 'upcoming')}
            {renderMatchGroup('Completed', matches.completed, false)}
          </div>
        ) : null}
      </section>
    </main>
  );
}
