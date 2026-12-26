import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '../components/Button.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { ErrorState } from '../components/ErrorState.tsx';
import { useToast } from '../components/Toast.tsx';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import type { AuthUser } from '../lib/auth.ts';
import { formatLocalDateTime } from '../lib/time.ts';
import type { MatchesResponse } from '../lib/types.ts';

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin' | 'superadmin';
  mutedUntil: string | null;
  banned: boolean;
}

interface AuditEntry {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
}

interface MetricsData {
  realtime: {
    connectedClients: number;
    broadcastCount: number;
    slowDisconnects: number;
    errorCount: number;
  };
  ballsLastMinute: number;
  aiUsage24h: Array<{ feature: string; status: string; count: number }>;
}

interface BugReport {
  id: string;
  reporterName: string;
  reporterEmail: string | null;
  pageUrl: string;
  deviceInfo: string;
  description: string;
  screenshotData: string | null;
  status: 'open' | 'resolved';
  createdAt: string;
}

interface Props {
  user: AuthUser | null;
  onNavigate: (path: string) => void;
}

export function Admin({ user, onNavigate }: Props) {
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [matches, setMatches] = useState<MatchesResponse | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [bugs, setBugs] = useState<BugReport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { showToast } = useToast();

  // Create match form
  const [matchId, setMatchId] = useState('');
  const [title, setTitle] = useState('');
  const [teamA, setTeamA] = useState('');
  const [teamB, setTeamB] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [busy, setBusy] = useState(false);

  // Delete chat message form
  const [deleteMsgId, setDeleteMsgId] = useState('');

  const isSuper = user?.role === 'superadmin';
  const isAllowed = user && (user.role === 'admin' || user.role === 'superadmin');

  const loadAll = useCallback(async () => {
    if (!isAllowed) return;
    try {
      const [m, u, list] = await Promise.all([
        apiGet<MetricsData>('/api/admin/metrics'),
        apiGet<{ users: AdminUser[] }>('/api/admin/users'),
        apiGet<MatchesResponse>('/api/matches'),
      ]);
      setMetrics(m);
      setUsers(u.users);
      setMatches(list);
      if (isSuper) {
        const [logs, bugData] = await Promise.all([
          apiGet<{ logs: AuditEntry[] }>('/api/admin/audit'),
          apiGet<{ bugs: BugReport[] }>('/api/admin/bugs'),
        ]);
        setAudit(logs.logs);
        setBugs(bugData.bugs);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load admin console.');
    }
  }, [isAllowed, isSuper]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!isAllowed) {
    return (
      <main className="page">
        <ErrorState
          title="Admin access required"
          message="Sign in with an admin or superadmin account to manage matches, moderation, and metrics."
          onRetry={() => onNavigate('/login')}
        />
      </main>
    );
  }

  async function runAction(label: string, fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
      showToast(label, 'success', 3500);
      await loadAll();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Action failed.';
      showToast(msg, 'error');
    }
  }

  async function handleCreateMatch(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await runAction(`Created match ${matchId}`, async () => {
      await apiPost('/api/admin/matches', {
        id: matchId.trim().toLowerCase(),
        title: title.trim(),
        teamA: teamA.trim(),
        teamB: teamB.trim(),
        startsAt: new Date(startsAt).toISOString(),
        oversLimit: 20,
      });
      setMatchId('');
      setTitle('');
      setTeamA('');
      setTeamB('');
      setStartsAt('');
    });
    setBusy(false);
  }

  return (
    <main className="page">
      <div className="score-meta" style={{ marginBottom: 16 }}>
        <h1 className="brand">Control Room</h1>
        <span className="cycle-tag">
          Signed in as {user.name} ({user.role})
        </span>
      </div>

      {error && <ErrorState title="Admin error" message={error} onRetry={() => void loadAll()} />}

      <section aria-label="Live metrics">
        <h2 className="section-title">Live Metrics</h2>
        {metrics ? (
          <div className="metrics-strip">
            <div className="metric-cell">
              <span className="metric-val num">{metrics.realtime.connectedClients}</span>
              <span className="metric-lbl">WS clients</span>
            </div>
            <div className="metric-cell">
              <span className="metric-val num">{metrics.ballsLastMinute}</span>
              <span className="metric-lbl">Balls / min</span>
            </div>
            <div className="metric-cell">
              <span className="metric-val num">{metrics.realtime.broadcastCount}</span>
              <span className="metric-lbl">Broadcasts</span>
            </div>
            <div className="metric-cell">
              <span className="metric-val num">{metrics.realtime.errorCount}</span>
              <span className="metric-lbl">WS errors</span>
            </div>
          </div>
        ) : (
          <EmptyState message="Metrics load once PostgreSQL is connected." />
        )}
        {metrics && metrics.aiUsage24h.length > 0 && (
          <p className="panel-note">
            AI usage (24h):{' '}
            {metrics.aiUsage24h.map((a) => `${a.feature}/${a.status}: ${a.count}`).join(' · ')}
          </p>
        )}
      </section>

      <section className="matches-block" aria-label="Match management">
        <h2 className="section-title">Schedule Match</h2>
        <form className="admin-grid-form" onSubmit={(e) => void handleCreateMatch(e)}>
          <input className="field" placeholder="match-id (e.g. final-2)" value={matchId} onChange={(e) => setMatchId(e.target.value)} required />
          <input className="field" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <input className="field" placeholder="Team A" value={teamA} onChange={(e) => setTeamA(e.target.value)} required />
          <input className="field" placeholder="Team B" value={teamB} onChange={(e) => setTeamB(e.target.value)} required />
          <input className="field" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
          <Button type="submit" variant="primary" loading={busy}>Create match</Button>
        </form>

        {matches && matches.matches.length > 0 && (
          <table className="ledger" style={{ marginTop: 16 }}>
            <thead>
              <tr>
                <th>Match</th>
                <th>Status</th>
                <th>Starts</th>
                <th className="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              {matches.matches.map((m) => (
                <tr key={m.id}>
                  <td>{m.title} ({m.id})</td>
                  <td>{m.status}</td>
                  <td>{formatLocalDateTime(m.startsAt)}</td>
                  <td className="num">
                    <div className="inline-actions">
                      <Button
                        size="sm"
                        onClick={() =>
                          void runAction(`Simulated next ball on ${m.id}`, async () => {
                            await apiPost(`/api/matches/${encodeURIComponent(m.id)}/simulate`, {});
                          })
                        }
                      >
                        Simulate ball
                      </Button>
                      {!m.isDemo && m.status !== 'cancelled' && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            void runAction(`Cancelled ${m.id}`, async () => {
                              await apiPatch(`/api/admin/matches/${encodeURIComponent(m.id)}`, {
                                status: 'cancelled',
                              });
                            })
                          }
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="matches-block" aria-label="Chat moderation">
        <h2 className="section-title">Delete Chat Message</h2>
        <div className="chat-form">
          <input
            className="field"
            placeholder="Chat message ID"
            value={deleteMsgId}
            onChange={(e) => setDeleteMsgId(e.target.value)}
          />
          <Button
            variant="danger"
            disabled={!deleteMsgId.trim()}
            onClick={() =>
              void runAction(`Deleted message ${deleteMsgId}`, async () => {
                await apiDelete(`/api/admin/chat/${encodeURIComponent(deleteMsgId.trim())}`);
                setDeleteMsgId('');
              })
            }
          >
            Delete
          </Button>
        </div>
      </section>

      <section className="matches-block" aria-label="Users and roles">
        <h2 className="section-title">Users {isSuper ? '& Roles' : '& Moderation'}</h2>
        {users.length === 0 ? (
          <EmptyState message="No users loaded." />
        ) : (
          <table className="ledger">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th className="num">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}{u.banned ? ' (BANNED)' : ''}</td>
                  <td>{u.email}</td>
                  <td>{u.role}</td>
                  <td className="num">
                    {u.role === 'superadmin' ? (
                      <span className="cycle-tag">Protected</span>
                    ) : (
                      <div className="inline-actions">
                        {isSuper && (
                          <Button
                            size="sm"
                            onClick={() =>
                              void runAction(`Updated role for ${u.email}`, async () => {
                                await apiPatch(`/api/admin/users/${u.id}/role`, {
                                  role: u.role === 'admin' ? 'fan' : 'admin',
                                });
                              })
                            }
                          >
                            {u.role === 'admin' ? 'Demote' : 'Make admin'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          onClick={() =>
                            void runAction(`Muted ${u.email}`, async () => {
                              await apiPost(`/api/admin/users/${u.id}/moderate`, {
                                action: 'mute',
                                durationMinutes: 30,
                              });
                            })
                          }
                        >
                          Mute 30m
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            void runAction(`${u.banned ? 'Unbanned' : 'Banned'} ${u.email}`, async () => {
                              await apiPost(`/api/admin/users/${u.id}/moderate`, {
                                action: u.banned ? 'unban' : 'ban',
                              });
                            })
                          }
                        >
                          {u.banned ? 'Unban' : 'Ban'}
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {isSuper && (
        <section className="matches-block" aria-label="Bug reports inbox">
          <h2 className="section-title">Bug Reports ({bugs.filter((b) => b.status === 'open').length} open)</h2>
          {bugs.length === 0 ? (
            <EmptyState message="No bug reports submitted yet." />
          ) : (
            <div className="bug-inbox">
              {bugs.map((bug) => (
                <article key={bug.id} className={`bug-card ${bug.status === 'resolved' ? 'bug-resolved' : ''}`}>
                  {bug.screenshotData && (
                    <a href={bug.screenshotData} target="_blank" rel="noopener noreferrer">
                      <img src={bug.screenshotData} alt={`Bug #${bug.id} screenshot`} className="bug-thumb" />
                    </a>
                  )}
                  <div className="bug-meta">
                    <div className="bug-meta-top">
                      <strong>{bug.reporterName}</strong>
                      <span className={`role-pill ${bug.status === 'open' ? 'role-admin' : 'role-fan'}`}>
                        {bug.status}
                      </span>
                    </div>
                    <p style={{ margin: '4px 0', fontSize: '0.92rem' }}>{bug.description}</p>
                    <p className="input-hint" style={{ margin: 0 }}>
                      {formatLocalDateTime(bug.createdAt)} · {bug.deviceInfo}
                    </p>
                    <p className="input-hint" style={{ margin: '2px 0 8px' }}>
                      {bug.pageUrl}
                    </p>
                    <Button
                      size="sm"
                      variant={bug.status === 'open' ? 'primary' : 'default'}
                      onClick={() =>
                        void runAction(`Marked bug #${bug.id} ${bug.status === 'open' ? 'resolved' : 'open'}`, async () => {
                          await apiPatch(`/api/admin/bugs/${bug.id}`, {
                            status: bug.status === 'open' ? 'resolved' : 'open',
                          });
                        })
                      }
                    >
                      {bug.status === 'open' ? 'Mark Resolved' : 'Reopen'}
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {isSuper && (
        <section className="matches-block" aria-label="Audit log">
          <h2 className="section-title">Audit Log</h2>
          {audit.length === 0 ? (
            <EmptyState message="No admin actions recorded yet." />
          ) : (
            <table className="ledger">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatLocalDateTime(entry.createdAt)}</td>
                    <td>{entry.actorEmail}</td>
                    <td>{entry.action}</td>
                    <td>{entry.targetType}:{entry.targetId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </main>
  );
}
