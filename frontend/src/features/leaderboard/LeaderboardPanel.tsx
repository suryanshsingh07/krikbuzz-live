export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  predictionsCount: number;
}

export interface LeaderboardData {
  matchId: string;
  cycle: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

interface Props {
  data: LeaderboardData | null;
}

export function LeaderboardPanel({ data }: Props) {
  return (
    <section aria-label="Leaderboard">
      <h2 className="section-title">Leaderboard</h2>

      {!data || data.entries.length === 0 ? (
        <p className="empty-note">No scored predictions yet for this loop.</p>
      ) : (
        <>
          {data.me && (
            <p className="locked-note">
              Your rank: <strong className="num">#{data.me.rank}</strong> ·{' '}
              <strong className="num">{data.me.points}</strong> pts ({data.me.exactHits} exact)
            </p>
          )}
          <table className="ledger">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Fan</th>
                <th className="num">Exact</th>
                <th className="num">Adj</th>
                <th className="num">Pts</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.slice(0, 10).map((entry) => (
                <tr key={entry.userId} className={data.me?.userId === entry.userId ? 'row-me' : undefined}>
                  <td className="num">{entry.rank}</td>
                  <td>{entry.name}</td>
                  <td className="num">{entry.exactHits}</td>
                  <td className="num">{entry.adjacentHits}</td>
                  <td className="num">
                    <strong>{entry.points}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
