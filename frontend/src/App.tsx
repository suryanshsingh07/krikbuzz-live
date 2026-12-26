import { useEffect, useState } from 'react';

type HealthState = 'checking' | 'ok' | 'offline';

export default function App() {
  const [health, setHealth] = useState<HealthState>('checking');

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('bad status'))))
      .then((data: { status?: string }) => {
        if (active) setHealth(data.status === 'ok' ? 'ok' : 'offline');
      })
      .catch(() => {
        if (active) setHealth('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="shell">
      <header className="shell-header">
        <h1 className="brand">Krikbuzz Live</h1>
        <span className="num" aria-live="polite">
          {health === 'ok' ? 'API ONLINE' : health === 'checking' ? 'CONNECTING' : 'API OFFLINE'}
        </span>
      </header>
      <p>Match centre foundation is up. Live scoreboard and engine follow in Phase 2.</p>
      <p className="status-line">Server status: {health}</p>
    </main>
  );
}
