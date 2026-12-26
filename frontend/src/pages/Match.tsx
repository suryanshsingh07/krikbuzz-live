import { ChevronLeft, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { ErrorState } from '../components/ErrorState.tsx';
import { KLoader } from '../components/KLoader.tsx';
import { MatchReactions } from '../components/MatchReactions.tsx';
import { ChatPanel, type ChatMessage } from '../features/chat/ChatPanel.tsx';
import { LeaderboardPanel, type LeaderboardData } from '../features/leaderboard/LeaderboardPanel.tsx';
import { PredictionsPanel } from '../features/predictions/PredictionsPanel.tsx';
import { ApiError, apiGet, apiPost } from '../lib/api.ts';
import type { AuthUser } from '../lib/auth.ts';
import { MatchSocketClient, type SocketStatus } from '../lib/socket.ts';
import type { BallRecord, InningsScore, MatchDetailResponse, Scoreboard } from '../lib/types.ts';
import { NotFound } from './NotFound.tsx';

type TabKey = 'live' | 'predict' | 'chat' | 'table';

interface MyPrediction {
  innings: number;
  over: number;
  bucket: '0-5' | '6-10' | '11+';
  points: number | null;
  actualRuns: number | null;
}

interface Props {
  matchId: string;
  user: AuthUser | null;
  socketStatus: SocketStatus;
  onSocketStatus: (status: SocketStatus) => void;
  onNavigate: (path: string) => void;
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
  if (ball.runsOffBat === 4) return { label: '4', kind: 'four', desc: 'FOUR runs off the bat' };
  if (ball.runsOffBat === 6) return { label: '6', kind: 'six', desc: 'SIX runs off the bat' };
  const total = ball.runsOffBat + ball.extrasRuns;
  if (total === 0) return { label: '•', kind: 'dot', desc: 'Dot ball' };
  const extraTag = ball.extrasType === 'bye' ? ' bye' : ball.extrasType === 'legbye' ? ' leg-bye' : '';
  return { label: `${total}`, kind: 'run', desc: `${total} run${total === 1 ? '' : 's'}${extraTag}` };
}

function renderInningsTable(inn: InningsScore) {
  return (
    <div key={inn.innings} className="innings-table-block">
      <h3 className="sub-title">
        Innings {inn.innings}: {inn.battingTeam} — {inn.runs}/{inn.wickets} ({inn.overs} ov, RR {inn.runRate.toFixed(2)})
      </h3>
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
          {inn.batters.map((b) => (
            <tr key={b.name} className={b.out ? 'muted' : undefined}>
              <td>
                {b.name}
                {!b.out ? '*' : ''}
                {b.dismissal && <span className="dismissal-sub">{b.dismissal}</span>}
              </td>
              <td className="num">{b.runs}</td>
              <td className="num">{b.balls}</td>
              <td className="num">{b.fours}</td>
              <td className="num">{b.sixes}</td>
              <td className="num">{b.strikeRate.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
          {inn.bowlers.map((bw) => (
            <tr key={bw.name}>
              <td>{bw.name}</td>
              <td className="num">{bw.overs}</td>
              <td className="num">{bw.runs}</td>
              <td className="num">{bw.wickets}</td>
              <td className="num">{bw.economy.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Match({ matchId, user, socketStatus, onSocketStatus, onNavigate }: Props) {
  const [tab, setTab] = useState<TabKey>('live');
  const [chatOpen, setChatOpen] = useState(false);
  const [popupRoom, setPopupRoom] = useState<string>('match'); // 'match' | 'global' | 'group:<CODE>'
  const [popupGroups, setPopupGroups] = useState<Array<{ code: string; name: string }>>([]);
  const [popupMessages, setPopupMessages] = useState<Array<{ id: string; userName: string; text: string; createdAt: string }>>([]);
  const [popupText, setPopupText] = useState('');
  const [popupSending, setPopupSending] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [recentBalls, setRecentBalls] = useState<BallRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null);
  const [myPredictions, setMyPredictions] = useState<MyPrediction[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [inningsSummary, setInningsSummary] = useState<{ innings: number; summaryText: string } | null>(null);
  const [stampKey, setStampKey] = useState(0);
  const [wicketAlerts, setWicketAlerts] = useState<boolean>(
    () => typeof window !== 'undefined' && localStorage.getItem('krikbuzz-wicket-alerts') === '1'
  );
  const [showingOfflineCache, setShowingOfflineCache] = useState(false);

  const refreshTimerRef = useRef<number | null>(null);
  const wicketAlertsRef = useRef(wicketAlerts);
  wicketAlertsRef.current = wicketAlerts;

  const canNotify = typeof window !== 'undefined' && 'Notification' in window;

  useEffect(() => {
    if (!chatOpen || !user) return;
    void apiGet<{ groups: Array<{ code: string; name: string }> }>('/api/chat/groups')
      .then((res) => setPopupGroups(res.groups))
      .catch(() => undefined);
  }, [chatOpen, user]);

  useEffect(() => {
    if (!chatOpen || popupRoom === 'match') return;
    let active = true;
    const fetchRoom = async () => {
      try {
        if (popupRoom === 'global') {
          const res = await apiGet<{ messages: Array<{ id: string; userName: string; text: string; createdAt: string }> }>('/api/chat/global');
          if (active) setPopupMessages(res.messages);
        } else if (popupRoom.startsWith('group:')) {
          const code = popupRoom.slice(6);
          const res = await apiGet<{ messages: Array<{ id: string; userName: string; text: string; createdAt: string }> }>(
            `/api/chat/groups/${encodeURIComponent(code)}`
          );
          if (active) setPopupMessages(res.messages);
        }
      } catch {
        // Ignore transient poll errors.
      }
    };
    void fetchRoom();
    const timer = window.setInterval(() => void fetchRoom(), 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [chatOpen, popupRoom]);

  async function handlePopupSend(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onNavigate('/login');
      return;
    }
    const trimmed = popupText.trim();
    if (!trimmed) return;
    setPopupSending(true);
    try {
      const endpoint =
        popupRoom === 'global'
          ? '/api/chat/global'
          : `/api/chat/groups/${encodeURIComponent(popupRoom.slice(6))}/messages`;
      const res = await apiPost<{ message: { id: string; userName: string; text: string; createdAt: string } }>(
        endpoint,
        { text: trimmed }
      );
      setPopupMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setPopupText('');
    } catch {
      // Errors handled silently or user can open full /chat page.
    } finally {
      setPopupSending(false);
    }
  }

  async function toggleWicketAlerts() {
    if (!canNotify) return;
    if (wicketAlerts) {
      setWicketAlerts(false);
      localStorage.setItem('krikbuzz-wicket-alerts', '0');
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm === 'granted') {
      setWicketAlerts(true);
      localStorage.setItem('krikbuzz-wicket-alerts', '1');
    }
  }

  const loadPredictionsAndBoard = useCallback(async (id: string, signedIn: boolean) => {
    try {
      const board = await apiGet<LeaderboardData>(`/api/matches/${encodeURIComponent(id)}/leaderboard`);
      setLeaderboard(board);
    } catch {
      // Keep last board on transient error.
    }
    if (signedIn) {
      try {
        const mine = await apiGet<{ predictions: MyPrediction[] }>(
          `/api/matches/${encodeURIComponent(id)}/predictions/me`
        );
        setMyPredictions(mine.predictions);
      } catch {
        setMyPredictions([]);
      }
    } else {
      setMyPredictions([]);
    }
  }, []);

  const loadScoreboard = useCallback(async (id: string) => {
    try {
      const detail = await apiGet<MatchDetailResponse>(`/api/matches/${encodeURIComponent(id)}`);
      setScoreboard(detail.scoreboard);
      try {
        localStorage.setItem(`krikbuzz-sb:${id}`, JSON.stringify(detail.scoreboard));
      } catch {
        // Ignore storage quota errors.
      }
      setShowingOfflineCache(false);
      setErrorMsg(null);
      setNotFound(false);
      return detail.scoreboard.lastSeq;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setErrorMsg(err instanceof ApiError ? err.message : 'Cannot reach the Krikbuzz server.');
      }
      return null;
    }
  }, []);

  const loadSnapshot = useCallback(
    async (id: string) => {
      setLoading(true);
      try {
        const [detailData, ballsData, chatData] = await Promise.all([
          apiGet<MatchDetailResponse>(`/api/matches/${encodeURIComponent(id)}`),
          apiGet<{ balls: BallRecord[] }>(`/api/matches/${encodeURIComponent(id)}/balls?since=0`),
          apiGet<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat`),
        ]);
        setScoreboard(detailData.scoreboard);
        try {
          localStorage.setItem(`krikbuzz-sb:${id}`, JSON.stringify(detailData.scoreboard));
        } catch {
          // Ignore storage quota errors.
        }
        setShowingOfflineCache(false);
        setRecentBalls([...ballsData.balls].slice(-12).reverse());
        setChatMessages(chatData.messages);
        setErrorMsg(null);
        setNotFound(false);
        await loadPredictionsAndBoard(id, Boolean(user));
        return detailData.scoreboard.lastSeq;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          // Offline fallback: show the last cached scoreboard snapshot for this match.
          try {
            const cached = localStorage.getItem(`krikbuzz-sb:${id}`);
            if (cached) {
              setScoreboard(JSON.parse(cached) as Scoreboard);
              setShowingOfflineCache(true);
            }
          } catch {
            // Ignore corrupt cache.
          }
          setErrorMsg(err instanceof ApiError ? err.message : 'Cannot reach the Krikbuzz server.');
        }
        return null;
      } finally {
        setLoading(false);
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
        void loadScoreboard(matchId);
      }, 250);
    };

    void loadSnapshot(matchId).then((initialSeq) => {
      if (cancelled || initialSeq === null) return;
      client = new MatchSocketClient({
        matchId,
        initialSince: initialSeq,
        onStatus: onSocketStatus,
        onBall: (ball) => {
          setRecentBalls((prev) => {
            if (prev.some((b) => b.seq === ball.seq)) return prev;
            return [ball, ...prev].slice(0, 12);
          });
          setStampKey((k) => k + 1);
          setErrorMsg(null);
          setShowingOfflineCache(false);
          if (
            ball.wicketType &&
            wicketAlertsRef.current &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            new Notification('Wicket!', {
              body: `${ball.dismissedPlayer ?? ball.striker} out (${ball.wicketType}) off ${ball.bowler}`,
            });
          }
          scheduleScoreRefresh();
        },
        onEvent: (event) => {
          if (event.type === 'leaderboard') {
            void loadPredictionsAndBoard(matchId, Boolean(user));
          } else if (event.type === 'chat' && event.message) {
            const incoming = event.message as ChatMessage;
            setChatMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev.slice(-99), incoming]
            );
          } else if (event.type === 'chat_deleted' && typeof event.messageId === 'string') {
            setChatMessages((prev) => prev.filter((m) => m.id !== event.messageId));
          } else if (event.type === 'commentary' && typeof event.seq === 'number' && typeof event.text === 'string') {
            setRecentBalls((prev) =>
              prev.map((b) => (b.seq === event.seq ? { ...b, commentary: String(event.text) } : b))
            );
          } else if (event.type === 'summary' && event.summary) {
            setInningsSummary(event.summary as { innings: number; summaryText: string });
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
  }, [loadPredictionsAndBoard, loadScoreboard, loadSnapshot, matchId, onSocketStatus, user]);

  if (notFound) {
    return <NotFound onNavigate={onNavigate} />;
  }

  const emptySlots = scoreboard
    ? Math.max(0, 6 - scoreboard.currentOverBalls.filter((b) => b.legal).length)
    : 6;

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'live', label: 'Live' },
    { key: 'predict', label: 'Predict' },
    { key: 'chat', label: 'Chat' },
    { key: 'table', label: 'Table' },
  ];

  return (
    <main className="page">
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
          <Button size="sm" onClick={() => void loadSnapshot(matchId)}>
            Refresh
          </Button>
        </div>
      )}

      {errorMsg && (
        <ErrorState
          title="Live feed is temporarily unavailable"
          message="We'll keep retrying automatically. Your last known score stays on screen."
          onRetry={() => void loadSnapshot(matchId)}
        />
      )}

      {loading && !scoreboard ? (
        <KLoader label="Loading live scoreboard..." />
      ) : scoreboard ? (
        <>
          <section className="scoreboard sticky-score" aria-label="Live scoreboard">
            <div className="score-meta">
              <span className="match-label">{scoreboard.title}</span>
              <span className="cycle-tag">
                Inn {scoreboard.currentInnings} · Loop {scoreboard.cycle} · Seq {scoreboard.lastSeq}
                {showingOfflineCache ? ' · Offline copy' : ''}
              </span>
              {canNotify && (
                <Button size="sm" onClick={() => void toggleWicketAlerts()}>
                  {wicketAlerts ? 'Wicket alerts: On' : 'Wicket alerts: Off'}
                </Button>
              )}
            </div>

            <div className="score-row">
              <div key={scoreboard.runs + '-' + scoreboard.wickets} className="score-big digit-roll" aria-live="polite" aria-atomic="true">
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
                {scoreboard.currentOverBalls.map((chip, idx) => {
                  const isNewest = idx === scoreboard.currentOverBalls.length - 1;
                  const animClass =
                    isNewest && (chip.kind === 'four' || chip.kind === 'six' || chip.kind === 'wicket')
                      ? ' stamp-pop'
                      : '';
                  return (
                    <span
                      key={isNewest ? `${chip.seq}-${stampKey}` : chip.seq}
                      className={`ball-stamp ${chip.kind}${animClass}`}
                    >
                      {chip.label}
                    </span>
                  );
                })}
                {Array.from({ length: emptySlots }).map((_, idx) => (
                  <span key={`empty-${idx}`} className="ball-stamp empty" aria-hidden="true" />
                ))}
              </div>
            </div>
          </section>

          <div className="mobile-tabs" role="tablist" aria-label="Match sections">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                className={`tab-btn ${tab === t.key ? 'active' : ''}`}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {inningsSummary && (
            <div className="summary-box" role="status">
              <strong>Innings {inningsSummary.innings} Summary</strong>
              <p>{inningsSummary.summaryText}</p>
            </div>
          )}

          <MatchReactions latestBall={recentBalls[0] ?? null} />

          <div className={`tab-panel ${tab === 'live' ? 'show-mobile' : ''}`}>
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
                    {scoreboard.striker && (
                      <tr>
                        <td>{scoreboard.striker.name}*</td>
                        <td className="num">{scoreboard.striker.runs}</td>
                        <td className="num">{scoreboard.striker.balls}</td>
                        <td className="num">{scoreboard.striker.fours}</td>
                        <td className="num">{scoreboard.striker.sixes}</td>
                        <td className="num">{scoreboard.striker.strikeRate.toFixed(1)}</td>
                      </tr>
                    )}
                    {scoreboard.nonStriker && (
                      <tr className="muted">
                        <td>{scoreboard.nonStriker.name}</td>
                        <td className="num">{scoreboard.nonStriker.runs}</td>
                        <td className="num">{scoreboard.nonStriker.balls}</td>
                        <td className="num">{scoreboard.nonStriker.fours}</td>
                        <td className="num">{scoreboard.nonStriker.sixes}</td>
                        <td className="num">{scoreboard.nonStriker.strikeRate.toFixed(1)}</td>
                      </tr>
                    )}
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
                  Partnership: {scoreboard.partnership.runs} ({scoreboard.partnership.balls}) · Extras: {scoreboard.extras.total} (wd {scoreboard.extras.wide}, nb {scoreboard.extras.noball}, b {scoreboard.extras.bye}, lb {scoreboard.extras.legbye})
                </p>
              </section>

              <section aria-label="Recent deliveries">
                <h2 className="section-title">Recent Balls</h2>
                {recentBalls.length === 0 ? (
                  <EmptyState message="No deliveries bowled yet." />
                ) : (
                  <ol className="feed">
                    {recentBalls.map((ball) => {
                      const info = ballLabel(ball);
                      return (
                        <li key={ball.seq} className="feed-item">
                          <span className="feed-over">{ball.over - 1}.{ball.ballInOver}</span>
                          <span className={`ball-stamp ${info.kind}`} style={{ width: 32, height: 32, fontSize: '0.8rem' }}>
                            {info.label}
                          </span>
                          <span className="feed-text">
                            <strong>{ball.bowler}</strong> to <strong>{ball.striker}</strong> — {info.desc}
                            {ball.commentary && <span className="commentary-line">{ball.commentary}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </div>
          </div>

          <div className={`tab-panel features-grid ${tab === 'predict' ? 'show-mobile' : ''}`}>
            <PredictionsPanel
              matchId={matchId}
              scoreboard={scoreboard}
              user={user}
              myPredictions={myPredictions}
              onPredicted={() => void loadPredictionsAndBoard(matchId, true)}
              onRequestAuth={() => onNavigate('/login')}
            />
            <LeaderboardPanel data={leaderboard} />
          </div>

          <div className="chat-block">
            <div className={`tab-panel ${tab === 'chat' ? 'show-mobile' : 'hide-desktop'}`}>
              <ChatPanel
                matchId={matchId}
                messages={chatMessages}
                user={user}
                onRequestAuth={() => onNavigate('/login')}
              />
            </div>
          </div>

          <div className={`tab-panel scorecard-full ${tab === 'table' ? 'show-mobile' : ''}`}>
            <h2 className="section-title">Full Scorecard</h2>
            {scoreboard.innings1 && scoreboard.innings1.batters.length > 0 ? (
              <>
                {renderInningsTable(scoreboard.innings1)}
                {scoreboard.innings2 && scoreboard.innings2.batters.length > 0 && renderInningsTable(scoreboard.innings2)}
              </>
            ) : (
              <EmptyState message="Full scorecard fills in once the first ball is bowled." />
            )}
          </div>

          {/* Right-edge yellow slide-out Fan Chat trigger */}
          {!chatOpen && (
            <button
              type="button"
              className="chat-drawer-tab"
              onClick={() => setChatOpen(true)}
              aria-label="Open live fan chat"
            >
              <ChevronLeft size={16} strokeWidth={2.8} />
              <span className="chat-drawer-label">
                <span>Live</span>
                <span>Chat</span>
              </span>
              {chatMessages.length > 0 && (
                <span className="chat-drawer-count num">{chatMessages.length}</span>
              )}
            </button>
          )}

          {/* Slide-out Fan Chat drawer (no page-dimming backdrop) */}
          <aside
            className={`chat-drawer ${chatOpen ? 'chat-drawer-open' : ''}`}
            aria-label="Live fan chat drawer"
          >
            <div className="chat-drawer-head">
              <strong>Live Fan Chat</strong>
              <button
                type="button"
                className="toast-close"
                onClick={() => setChatOpen(false)}
                aria-label="Close fan chat"
              >
                <X size={18} />
              </button>
            </div>
            <div className="chat-popup-switcher">
              <select
                className="auth-input"
                style={{ minHeight: 32, fontSize: '0.8rem', padding: '0 8px', flex: 1 }}
                value={popupRoom}
                onChange={(e) => {
                  setPopupRoom(e.target.value);
                  setPopupMessages([]);
                }}
                aria-label="Switch chat room"
              >
                <option value="match">This Match</option>
                <option value="global">Global Chat</option>
                {popupGroups.map((g) => (
                  <option key={g.code} value={`group:${g.code}`}>
                    Group: {g.name} ({g.code})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="link-btn"
                style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}
                onClick={() => {
                  setChatOpen(false);
                  onNavigate(
                    popupRoom.startsWith('group:')
                      ? `/chat?code=${encodeURIComponent(popupRoom.slice(6))}`
                      : '/chat'
                  );
                }}
              >
                Manage
              </button>
            </div>
            <div className="chat-drawer-body">
              {popupRoom === 'match' ? (
                <ChatPanel
                  matchId={matchId}
                  messages={chatMessages}
                  user={user}
                  onRequestAuth={() => onNavigate('/login')}
                />
              ) : (
                <section className="chat-panel-shell">
                  <ol className="chat-list">
                    {popupMessages.length === 0 ? (
                      <li className="empty-note">No messages yet.</li>
                    ) : (
                      popupMessages.map((msg) => (
                        <li key={msg.id} className="chat-item">
                          <div className="chat-head">
                            <strong>{msg.userName}</strong>
                            <span className="chat-time">
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="chat-text">{msg.text}</p>
                        </li>
                      ))
                    )}
                  </ol>
                  <form className="chat-form" onSubmit={(e) => void handlePopupSend(e)}>
                    <input
                      className="field"
                      type="text"
                      maxLength={300}
                      placeholder={user ? 'Write a message...' : 'Sign in to chat'}
                      value={popupText}
                      onChange={(e) => setPopupText(e.target.value)}
                      disabled={popupSending}
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={popupSending || (Boolean(user) && !popupText.trim())}
                    >
                      {popupSending ? '...' : 'Send'}
                    </button>
                  </form>
                </section>
              )}
            </div>
          </aside>
        </>
      ) : null}
    </main>
  );
}
