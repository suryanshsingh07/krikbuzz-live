import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AskPanel } from '../features/ask/AskPanel.tsx';
import { apiGet } from '../lib/api.ts';
import type { MatchesResponse, PublicMatch } from '../lib/types.ts';

export function AskPage() {
  const [matches, setMatches] = useState<PublicMatch[]>([]);
  const [selectedId, setSelectedId] = useState('demo');

  useEffect(() => {
    void apiGet<MatchesResponse>('/api/matches')
      .then((res) => {
        setMatches(res.matches);
        if (res.matches.length > 0 && !res.matches.some((m) => m.id === 'demo')) {
          setSelectedId(res.matches[0]!.id);
        }
      })
      .catch(() => undefined);
  }, []);

  return (
    <main className="page" style={{ maxWidth: 780 }}>
      <div className="score-meta" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Sparkles size={22} color="#0F4D3A" />
          <h1 className="brand" style={{ fontSize: '1.8rem' }}>Ask AI</h1>
        </div>
        {matches.length > 1 && (
          <select
            className="auth-input"
            style={{ width: 'auto', minHeight: 38 }}
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label="Choose match"
          >
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="ask-page-card">
        <AskPanel matchId={selectedId} fullHeight />
      </div>
    </main>
  );
}
