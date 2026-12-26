import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiGet } from './lib/api.ts';
import type { BallRecord, MatchDetailResponse, MatchesResponse, PublicMatch, Scoreboard } from './lib/types.ts';

type ConnectionState = 'connecting' | 'live' | 'error';

function ballLabel(ball: BallRecord): { label: string; kind: string; desc: string } {
  if (ball.wicketType) {
    return {
      label: 'W',
      kind: 'wicket',
      desc: `WICKET — ${ball.dismissedPlayer ?? ball.striker} ${ball.wicketType}`,
    };
  }
  if (ball.extrasType === 'wide') {
    return {
      label: ball.extrasRuns > 1 ? `Wd+${ball.extrasRuns - 1}` : 'Wd',
      kind: 'wide',
      desc: `Wide (${ball.extrasRuns} extra${ball.extrasRuns === 1 ? '' : 's'})`,
    };
  }
  if (ball.extrasType === 'noball') {
    return {
      label: ball.runsOffBat > 0 ? `Nb+${ball.runsOffBat}` : 'Nb',
      kind: 'noball',
      desc: `No-ball${ball.runsOffBat > 0 ? `, ${ball.runsOffBat} off the bat` : ''}`,
    };
  }
  if (ball.runsOffBat === 4) {
    return { label: '4', kind: 'four', desc: 'FOUR runs off the bat' };
  }
  if (ball.runsOffBat === 6) {
    return { label: '6', kind: 'six', desc: 'SIX runs off the bat' };
  }
  const total = ball.runsOffBat + ball.extrasRuns;
  if (total === 0) {
    return { label: '•', kind: 'dot', desc: 'Dot ball' };
  }
  const extraTag = ball.extrasType === 'bye' ? ' bye' : ball.extrasType === 'legbye' ? ' leg-bye' : '';
  return {
    label: `${total}`,
    kind: 'run',
    desc: `${total} run${total === 1 ? '' : 's'}${extraTag}`,
  };
}

function formatOverBall(ball: BallRecord): string {
  return `${ball.over - 1}.${ball.ballInOver}`;
}

export default function App() {
  const [conn, setConn] = useState<ConnectionState>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string>('demo');
  const [matches, setMatches] = useState<MatchesResponse | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [recentBalls, setRecentBalls] = useState<BallRecord[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('krikbuzz-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('krikbuzz-theme', theme);
  }, [theme]);

  const loadSnapshot = useCallback(async (matchId: string) => {
    try {
      const [listData, detailData, ballsData] = await Promise.all([
        apiGet<MatchesResponse>('/api/matches'),
        apiGet<MatchDetailResponse>(`/api/matches/${encodeURIComponent(matchId)}`),
        apiGet<{ balls: BallRecord[] }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=0`),
      ]);
      setMatches(listData);
      setScoreboard(detailData.scoreboard);
      setRecentBalls([...ballsData.balls].slice(-12).reverse());
      setConn('live');
      setErrorMsg(null);
    } catch (err) {
      setConn('error');
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Cannot reach the Krikbuzz server.');
      }
    }
  }, []);

  useEffect(() => {
    void loadSnapshot(activeMatchId);
    const id = window.setInterval(() => {
      void loadSnapshot(activeMatchId);
    }, 2500);
    return () => window.clearInterval(id);
  }, [activeMatchId, loadSnapshot]);

  const emptySlots = scoreboard
    ? Math.max(0, 6 - scoreboard.currentOverBalls.filter((b) => b.legal).length)
    : 6;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <h1 className="brand">Krikbuzz Live</h1>
          <div className="topbar-actions">
            <span
              className={`status-badge ${conn === 'live' ? 'live' : conn === 'error' ? 'offline' : ''}`}
              aria-live="polite"
            >
              <span className="dot" aria-hidden="true" />
              {conn === 'live' ? 'Live' : conn === 'connecting' ? 'Connecting' : 'DB Offline'}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </div>
      </header>

      <main className="page">
        {conn === 'error' && (
          <div className="banner" role="alert">
            <div>
              <strong>Match feed unavailable</strong>
              <p>{errorMsg ?? 'PostgreSQL is not reachable yet. Start Postgres or set DATABASE_URL in backend/.env.'}</p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadSnapshot(activeMatchId)}>
              Retry
            </button>
          </div>
        )}

        {scoreboard ? (
          <>
            <section className="scoreboard" aria-label="Live scoreboard">
              <div className="score-meta">
                <span className="match-label">{scoreboard.title}</span>
                <span className="cycle-tag">
                  Innings {scoreboard.currentInnings} · Loop {scoreboard.cycle} · Seq {scoreboard.lastSeq}
                </span>
              </div>

              <div className="score-row">
                <div className="score-big" aria-live="polite" aria-atomic="true">
                  {scoreboard.runs}/{scoreboard.wickets}
                </div>
                <div className="score-side">
                  <span className="score-overs">{scoreboard.overs} ov</span>
                  <span className="score-rr">
                    {scoreboard.battingTeam} · CRR {scoreboard.runRate.toFixed(2)}
                    {scoreboard.requiredRate !== null ? ` · RRR ${scoreboard.requiredRate.toFixed(2)}` : ''}
                  </span>
                </div>
              </div>

              {scoreboard.target !== null && scoreboard.requiredRuns !== null && scoreboard.ballsRemaining !== null && (
                <p className="chase-line">
                  Target {scoreboard.target} · Need {scoreboard.requiredRuns} off {scoreboard.ballsRemaining} balls
                </p>
              )}

              <div className="over-strip" aria-label={`Over ${scoreboard.currentOver} balls`}>
                <span className="over-strip-label">Over {scoreboard.currentOver}</span>
                <div className="over-balls">
                  {scoreboard.currentOverBalls.map((chip) => (
                    <span key={chip.seq} className={`ball-stamp ${chip.kind}`} title={`${chip.runs} run(s)`}>
                      {chip.label}
                    </span>
                  ))}
                  {Array.from({ length: emptySlots }).map((_, idx) => (
                    <span key={`empty-${idx}`} className="ball-stamp empty" aria-hidden="true" />
                  ))}
                </div>
              </div>
            </section>

            <div className="grid">
              <section aria-label="Crease and bowling figures">
                <h2 className="section-title">At the Crease</h2>
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>Batter</th>
                      <th className="num">R</th>
                      <th className="num">B</th>
                      <th className="num">4s</th>
                      <th className="num">6s</th>
                      <th className="num">SR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scoreboard.striker ? (
                      <tr>
                        <td>{scoreboard.striker.name}*</td>
                        <td className="num">{scoreboard.striker.runs}</td>
                        <td className="num">{scoreboard.striker.balls}</td>
                        <td className="num">{scoreboard.striker.fours}</td>
                        <td className="num">{scoreboard.striker.sixes}</td>
                        <td className="num">{scoreboard.striker.strikeRate.toFixed(1)}</td>
                      </tr>
                    ) : null}
                    {scoreboard.nonStriker ? (
                      <tr className="muted">
                        <td>{scoreboard.nonStriker.name}</td>
                        <td className="num">{scoreboard.nonStriker.runs}</td>
                        <td className="num">{scoreboard.nonStriker.balls}</td>
                        <td className="num">{scoreboard.nonStriker.fours}</td>
                        <td className="num">{scoreboard.nonStriker.sixes}</td>
                        <td className="num">{scoreboard.nonStriker.strikeRate.toFixed(1)}</td>
                      </tr>
                    ) : null}
                    {!scoreboard.striker && !scoreboard.nonStriker && (
                      <tr>
                        <td colSpan={6} className="empty-note">Waiting for first ball.</td>
                      </tr>
                    )}
                  </tbody>
                </table>

                <h2 className="section-title">Current Bowler</h2>
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>Bowler</th>
                      <th className="num">O</th>
                      <th className="num">R</th>
                      <th className="num">W</th>
                      <th className="num">Econ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scoreboard.currentBowler ? (
                      <tr>
                        <td>{scoreboard.currentBowler.name}</td>
                        <td className="num">{scoreboard.currentBowler.overs}</td>
                        <td className="num">{scoreboard.currentBowler.runs}</td>
                        <td className="num">{scoreboard.currentBowler.wickets}</td>
                        <td className="num">{scoreboard.currentBowler.economy.toFixed(2)}</td>
                      </tr>
                    ) : (
                      <tr>
                        <td colSpan={5} className="empty-note">Waiting for first ball.</td>
                      </tr>
                    )}
                  </tbody>
                </table>

                <p className="empty-note">
                  Partnership: {scoreboard.partnership.runs} ({scoreboard.partnership.balls}) · Extras: {scoreboard.extras.total}{' '}
                  (wd {scoreboard.extras.wide}, nb {scoreboard.extras.noball}, b {scoreboard.extras.bye}, lb {scoreboard.extras.legbye})
                </p>
              </section>

              <section aria-label="Recent deliveries">
                <h2 className="section-title">Recent Balls</h2>
                {recentBalls.length === 0 ? (
                  <p className="empty-note">No deliveries bowled yet.</p>
                ) : (
                  <ol className="feed">
                    {recentBalls.map((ball) => {
                      const info = ballLabel(ball);
                      return (
                        <li key={ball.seq} className="feed-item">
                          <span className="feed-over">{formatOverBall(ball)}</span>
                          <span className={`ball-stamp ${info.kind}`} style={{ width: 32, height: 32, fontSize: '0.8rem' }}>
                            {info.label}
                          </span>
                          <span className="feed-text">
                            <strong>{ball.bowler}</strong> to <strong>{ball.striker}</strong> — {info.desc}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </div>
          </>
        ) : (
          <section className="scoreboard">
            <div className="match-label">Coastal Strikers vs Highland Rovers</div>
            <div className="score-big num">—/—</div>
            <p className="empty-note">
              {conn === 'connecting'
                ? 'Loading live scoreboard...'
                : 'No match data loaded until PostgreSQL is running and seeded.'}
            </p>
          </section>
        )}

        <section className="matches-block" aria-label="Matches">
          <h2 className="section-title">Matches</h2>
          {matches && matches.matches.length > 0 ? (
            matches.matches.map((m: PublicMatch) => (
              <div key={m.id} className="match-row">
                <div>
                  <div className="match-row-title">{m.title}</div>
                  <div className="match-row-meta">
                    {m.status.toUpperCase()} · {new Date(m.startsAt).toLocaleString()} · {m.oversLimit} overs
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${m.id === activeMatchId ? 'btn-primary' : ''}`}
                  onClick={() => setActiveMatchId(m.id)}
                >
                  {m.id === activeMatchId ? 'Watching' : 'Open'}
                </button>
              </div>
            ))
          ) : (
            <p className="empty-note">No matches available yet.</p>
          )}
        </section>
      </main>
    </>
  );
}
