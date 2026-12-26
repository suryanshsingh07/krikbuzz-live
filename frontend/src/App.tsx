import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ConnectionStatus } from './components/ConnectionStatus.tsx';
import { ChatPanel, type ChatMessage } from './features/chat/ChatPanel.tsx';
import { LeaderboardPanel, type LeaderboardData } from './features/leaderboard/LeaderboardPanel.tsx';
import { PredictionsPanel } from './features/predictions/PredictionsPanel.tsx';
import { ApiError, apiGet, apiPost } from './lib/api.ts';
import { clearAuth, getStoredUser, saveAuth, type AuthUser } from './lib/auth.ts';
import { MatchSocketClient, type SocketStatus } from './lib/socket.ts';
import type { BallRecord, MatchDetailResponse, MatchesResponse, PublicMatch, Scoreboard } from './lib/types.ts';

interface MyPrediction {
  innings: number;
  over: number;
  bucket: '0-5' | '6-10' | '11+';
  points: number | null;
  actualRuns: number | null;
}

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
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string>('demo');
  const [matches, setMatches] = useState<MatchesResponse | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [recentBalls, setRecentBalls] = useState<BallRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null);
  const [myPredictions, setMyPredictions] = useState<MyPrediction[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [authMode, setAuthMode] = useState<'closed' | 'login' | 'signup'>('closed');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('krikbuzz-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('krikbuzz-theme', theme);
  }, [theme]);

  const loadPredictionsAndBoard = useCallback(
    async (matchId: string, signedIn: boolean) => {
      try {
        const board = await apiGet<LeaderboardData>(
          `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
        );
        setLeaderboard(board);
      } catch {
        // Keep last leaderboard state on transient error.
      }
      if (signedIn) {
        try {
          const mine = await apiGet<{ predictions: MyPrediction[] }>(
            `/api/matches/${encodeURIComponent(matchId)}/predictions/me`
          );
          setMyPredictions(mine.predictions);
        } catch {
          setMyPredictions([]);
        }
      } else {
        setMyPredictions([]);
      }
    },
    []
  );

  const loadScoreboard = useCallback(async (matchId: string) => {
    try {
      const detail = await apiGet<MatchDetailResponse>(`/api/matches/${encodeURIComponent(matchId)}`);
      setScoreboard(detail.scoreboard);
      setErrorMsg(null);
      return detail.scoreboard.lastSeq;
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Cannot reach the Krikbuzz server.');
      }
      return null;
    }
  }, []);

  const loadSnapshot = useCallback(
    async (matchId: string) => {
      try {
        const [listData, detailData, ballsData, chatData] = await Promise.all([
          apiGet<MatchesResponse>('/api/matches'),
          apiGet<MatchDetailResponse>(`/api/matches/${encodeURIComponent(matchId)}`),
          apiGet<{ balls: BallRecord[] }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=0`),
          apiGet<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(matchId)}/chat`),
        ]);
        setMatches(listData);
        setScoreboard(detailData.scoreboard);
        setRecentBalls([...ballsData.balls].slice(-12).reverse());
        setChatMessages(chatData.messages);
        setErrorMsg(null);
        await loadPredictionsAndBoard(matchId, Boolean(user));
        return detailData.scoreboard.lastSeq;
      } catch (err) {
        if (err instanceof ApiError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg('Cannot reach the Krikbuzz server.');
        }
        return null;
      }
    },
    [loadPredictionsAndBoard, user]
  );

  useEffect(() => {
    let cancelled = false;
    let client: MatchSocketClient | null = null;

    const scheduleScoreRefresh = () => {
      if (refreshTimerRef.current !== null) return;
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        void loadScoreboard(activeMatchId);
      }, 250);
    };

    void loadSnapshot(activeMatchId).then((initialSeq) => {
      if (cancelled) return;
      client = new MatchSocketClient({
        matchId: activeMatchId,
        initialSince: initialSeq ?? 0,
        onStatus: setSocketStatus,
        onBall: (ball) => {
          setRecentBalls((prev) => {
            if (prev.some((b) => b.seq === ball.seq)) return prev;
            return [ball, ...prev].slice(0, 12);
          });
          setErrorMsg(null);
          scheduleScoreRefresh();
        },
        onEvent: (event) => {
          if (event.type === 'leaderboard') {
            void loadPredictionsAndBoard(activeMatchId, Boolean(user));
          } else if (event.type === 'chat' && event.message) {
            const incoming = event.message as ChatMessage;
            setChatMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev.slice(-99), incoming]
            );
          } else if (event.type === 'chat_deleted' && typeof event.messageId === 'string') {
            setChatMessages((prev) => prev.filter((m) => m.id !== event.messageId));
          }
        },
      });
      client.start();
    });

    return () => {
      cancelled = true;
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      client?.stop();
    };
  }, [activeMatchId, loadPredictionsAndBoard, loadScoreboard, loadSnapshot, user]);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const path = authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const payload =
        authMode === 'signup'
          ? { email: authEmail, password: authPassword, name: authName }
          : { email: authEmail, password: authPassword };
      const res = await apiPost<{ token: string; user: AuthUser }>(path, payload);
      saveAuth(res.token, res.user);
      setUser(res.user);
      setAuthMode('closed');
      setAuthPassword('');
      void loadPredictionsAndBoard(activeMatchId, true);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setAuthBusy(false);
    }
  }

  function handleLogout() {
    clearAuth();
    setUser(null);
    setMyPredictions([]);
  }

  const emptySlots = scoreboard
    ? Math.max(0, 6 - scoreboard.currentOverBalls.filter((b) => b.legal).length)
    : 6;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <h1 className="brand">Krikbuzz Live</h1>
          <div className="topbar-actions">
            <ConnectionStatus status={socketStatus} />
            {user ? (
              <button type="button" className="btn btn-sm" onClick={handleLogout}>
                {user.name} · Sign out
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAuthMode((m) => (m === 'closed' ? 'login' : 'closed'))}
              >
                Log in
              </button>
            )}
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
        {authMode !== 'closed' && !user && (
          <section className="auth-panel" aria-label={authMode === 'signup' ? 'Sign up' : 'Log in'}>
            <form className="auth-form" onSubmit={(e) => void handleAuthSubmit(e)}>
              {authMode === 'signup' && (
                <input
                  className="field"
                  type="text"
                  placeholder="Name"
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  required
                />
              )}
              <input
                className="field"
                type="email"
                placeholder="Email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                required
              />
              <input
                className="field"
                type="password"
                placeholder="Password (8+ chars)"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                minLength={authMode === 'signup' ? 8 : 1}
                required
              />
              <button type="submit" className="btn btn-primary" disabled={authBusy}>
                {authBusy ? '...' : authMode === 'signup' ? 'Create account' : 'Log in'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setAuthError(null);
                  setAuthMode((m) => (m === 'login' ? 'signup' : 'login'));
                }}
              >
                {authMode === 'login' ? 'Need an account?' : 'Have an account?'}
              </button>
            </form>
            {authError && (
              <p className="msg-err" role="alert">
                {authError}
              </p>
            )}
          </section>
        )}

        {(socketStatus === 'reconnecting' || socketStatus === 'offline') && (
          <div className="banner" role="status">
            <div>
              <strong>
                {socketStatus === 'offline'
                  ? "You're offline. Catching up when you're back."
                  : 'Reconnecting to live feed...'}
              </strong>
              <p>Last known score stays on screen while we resume from the latest ball.</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => void loadSnapshot(activeMatchId)}>
              Refresh
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="banner" role="alert">
            <div>
              <strong>Match feed unavailable</strong>
              <p>{errorMsg}</p>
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

            <div className="features-grid">
              <PredictionsPanel
                matchId={activeMatchId}
                scoreboard={scoreboard}
                user={user}
                myPredictions={myPredictions}
                onPredicted={() => void loadPredictionsAndBoard(activeMatchId, true)}
                onRequestAuth={() => setAuthMode('login')}
              />
              <LeaderboardPanel data={leaderboard} />
            </div>

            <div className="chat-block">
              <ChatPanel
                matchId={activeMatchId}
                messages={chatMessages}
                user={user}
                onRequestAuth={() => setAuthMode('login')}
              />
            </div>
          </>
        ) : (
          <section className="scoreboard">
            <div className="match-label">Coastal Strikers vs Highland Rovers</div>
            <div className="score-big num">—/—</div>
            <p className="empty-note">
              {errorMsg
                ? 'No match data loaded until PostgreSQL is running and seeded.'
                : 'Loading live scoreboard...'}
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
