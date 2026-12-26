/**
 * WebSocket fan-out load test for 50, 500, or 1,000 concurrent clients.
 *
 * Usage:
 *   npx tsx tests/load/ws-load.ts --url ws://localhost:3000 --matchId demo --clients 50 --duration 15
 */
import WebSocket from 'ws';

function getArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]!;
  return fallback;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx]!;
}

async function main(): Promise<void> {
  const baseUrl = getArg('url', 'ws://localhost:3000').replace(/\/$/, '');
  const matchId = getArg('matchId', 'demo');
  const clientCount = Number(getArg('clients', '50'));
  const durationSec = Number(getArg('duration', '15'));
  const since = Number(getArg('since', '0'));

  console.log(`[load] Connecting ${clientCount} clients to ${baseUrl}/ws?matchId=${matchId}&since=${since}`);

  const sockets: WebSocket[] = [];
  const seenPerClient: Array<Set<number>> = Array.from({ length: clientCount }, () => new Set());
  const allBallSeqs = new Set<number>();
  const latenciesMs: number[] = [];
  let totalBytes = 0;
  let totalMessages = 0;
  let duplicateCount = 0;
  let connectErrors = 0;
  let openedCount = 0;

  await Promise.all(
    Array.from({ length: clientCount }, (_, idx) => {
      return new Promise<void>((resolve) => {
        const ws = new WebSocket(`${baseUrl}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`);
        sockets.push(ws);

        const timeout = setTimeout(() => {
          connectErrors += 1;
          resolve();
        }, 10_000);

        ws.on('open', () => {
          openedCount += 1;
          clearTimeout(timeout);
          resolve();
        });

        ws.on('message', (raw) => {
          const buf = raw.toString();
          totalBytes += Buffer.byteLength(buf, 'utf8');
          totalMessages += 1;

          try {
            const msg = JSON.parse(buf) as { type?: string; seq?: number; emittedAt?: number };
            if (msg.type === 'ball' && typeof msg.seq === 'number') {
              const seen = seenPerClient[idx]!;
              if (seen.has(msg.seq)) {
                duplicateCount += 1;
              } else {
                seen.add(msg.seq);
              }
              allBallSeqs.add(msg.seq);
              if (typeof msg.emittedAt === 'number') {
                latenciesMs.push(Math.max(0, Date.now() - msg.emittedAt));
              }
            }
          } catch {
            // ignore non-JSON frames
          }
        });

        ws.on('error', () => {
          connectErrors += 1;
          clearTimeout(timeout);
          resolve();
        });
      });
    })
  );

  console.log(`[load] Connected: ${openedCount}/${clientCount} (errors: ${connectErrors}). Measuring for ${durationSec}s...`);

  await new Promise((resolve) => setTimeout(resolve, durationSec * 1000));

  for (const ws of sockets) {
    ws.close(1000, 'load test complete');
  }

  let missedTotal = 0;
  const expectedSeqs = [...allBallSeqs].sort((a, b) => a - b);
  for (const seen of seenPerClient) {
    for (const seq of expectedSeqs) {
      if (!seen.has(seq)) missedTotal += 1;
    }
  }

  latenciesMs.sort((a, b) => a - b);
  const avgBytes = totalMessages > 0 ? Math.round(totalBytes / totalMessages) : 0;

  console.log('\n--- WebSocket Load Test Report ---');
  console.log(`Clients opened : ${openedCount}/${clientCount}`);
  console.log(`Connect errors : ${connectErrors}`);
  console.log(`Unique balls   : ${expectedSeqs.length}`);
  console.log(`Total messages : ${totalMessages}`);
  console.log(`Avg msg size   : ${avgBytes} bytes`);
  console.log(`Duplicates     : ${duplicateCount}`);
  console.log(`Missed balls   : ${missedTotal}`);
  console.log(`Latency p50    : ${percentile(latenciesMs, 50)} ms`);
  console.log(`Latency p95    : ${percentile(latenciesMs, 95)} ms`);
  console.log(`Latency max    : ${latenciesMs[latenciesMs.length - 1] ?? 0} ms`);

  const passed =
    openedCount === clientCount &&
    missedTotal === 0 &&
    duplicateCount === 0 &&
    (latenciesMs[latenciesMs.length - 1] ?? 0) <= 1000;

  console.log(`Result         : ${passed ? 'PASS' : 'CHECK (see metrics above)'}`);
}

main().catch((err) => {
  console.error('[load] fatal error:', err);
  process.exit(1);
});
