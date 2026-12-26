import { hasDatabaseConfig, query } from '../db/client.js';
import type { BallRecord, ScriptedDelivery } from '../engine/script.js';
import { generateText, isLlmConfigured } from './llm.js';

const memoryCache = new Map<string, { text: string; provider: string }>();
const inFlightBatches = new Set<string>();

/** Extract every integer token appearing in a string. */
export function extractNumbers(text: string): string[] {
  return text.match(/\b\d+\b/g) ?? [];
}

/**
 * Validate that a generated line only uses numbers and player names present in the ball data.
 * Rejects hallucinated stats or invented player names immediately.
 */
export function validateBallCommentary(line: string, ball: Pick<
  ScriptedDelivery,
  'over' | 'ballInOver' | 'striker' | 'nonStriker' | 'bowler' | 'runsOffBat' | 'extrasRuns' | 'dismissedPlayer' | 'wicketType'
>): boolean {
  const cleaned = line.trim();
  if (cleaned.length < 8 || cleaned.length > 220) return false;

  // Never say "out" or "wicket" on a non-wicket delivery.
  if (!ball.wicketType && /\b(out|wicket|dismissed|departs|gone|bowled|caught|stumped|lbw)\b/i.test(cleaned)) {
    return false;
  }

  const allowedNumbers = new Set<string>([
    String(ball.over),
    String(Math.max(0, ball.over - 1)),
    String(ball.ballInOver),
    String(ball.runsOffBat),
    String(ball.extrasRuns),
    String(ball.runsOffBat + ball.extrasRuns),
  ]);

  for (const num of extractNumbers(cleaned)) {
    if (!allowedNumbers.has(num)) return false;
  }

  // Ensure any capitalized word mid-sentence belongs to an allowed player name or common cricket term.
  const allowedNameTokens = new Set<string>();
  for (const fullName of [ball.striker, ball.nonStriker, ball.bowler, ball.dismissedPlayer ?? '']) {
    for (const part of fullName.split(/\s+/)) {
      if (part) allowedNameTokens.add(part.toLowerCase());
    }
  }

  const commonTerms = new Set([
    'four', 'six', 'out', 'wicket', 'wide', 'noball', 'bye', 'legbye', 'over', 'ball',
    'caught', 'bowled', 'lbw', 'stumped', 'run', 'runs', 'dot', 'mid', 'off', 'leg',
    'cover', 'point', 'slip', 'deep', 'long', 'square', 'fine', 'straight', 'extra',
    't20', 'yorker', 'bouncer', 'drive', 'pull', 'cut', 'sweep', 'loft', 'boundary',
    'big', 'crisp', 'driven', 'clean', 'nice', 'short', 'full', 'tight', 'good',
    'massive', 'quick', 'what', 'that', 'and', 'no', 'overstepped', 'beaten', 'all', 'great',
  ]);

  const words = cleaned.split(/[^A-Za-z]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    if (word[0] === word[0]!.toUpperCase() && word.length > 2) {
      const lower = word.toLowerCase();
      if (!allowedNameTokens.has(lower) && !commonTerms.has(lower)) {
        return false;
      }
    }
  }

  return true;
}

function hashPick(key: string, options: string[]): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return options[h % options.length]!;
}

/** Deterministic varied template fallback when LLM is unavailable or fails validation. */
export function buildTemplateCommentary(ball: Pick<
  ScriptedDelivery,
  'eventKey' | 'striker' | 'bowler' | 'runsOffBat' | 'extrasType' | 'extrasRuns' | 'wicketType' | 'dismissedPlayer'
>): string {
  const striker = ball.striker.split(' ')[0] ?? ball.striker;
  const bowler = ball.bowler.split(' ')[0] ?? ball.bowler;

  if (ball.wicketType) {
    const out = (ball.dismissedPlayer ?? ball.striker).split(' ')[0] ?? ball.striker;
    return hashPick(ball.eventKey, [
      `Wicket! ${out} goes (${ball.wicketType}), ${bowler} strikes.`,
      `${bowler} breaks through — ${out} is out ${ball.wicketType}.`,
      `Big moment: ${out} departs ${ball.wicketType} off ${bowler}.`,
    ]);
  }
  if (ball.extrasType === 'wide') {
    return hashPick(ball.eventKey, [
      `${bowler} drifts outside the line, wide called (${ball.extrasRuns}).`,
      `Wide ball from ${bowler}, ${ball.extrasRuns} extra added.`,
    ]);
  }
  if (ball.extrasType === 'noball') {
    return ball.runsOffBat > 0
      ? `No-ball by ${bowler}, and ${striker} puts it away for ${ball.runsOffBat}.`
      : `Overstepped by ${bowler}, no-ball signalled (${ball.extrasRuns}).`;
  }
  if (ball.runsOffBat === 6) {
    return hashPick(ball.eventKey, [
      `Six! ${striker} launches ${bowler} cleanly over the rope.`,
      `All the way for 6 — ${striker} gets hold of ${bowler}.`,
      `Massive strike from ${striker}, 6 runs off ${bowler}.`,
    ]);
  }
  if (ball.runsOffBat === 4) {
    return hashPick(ball.eventKey, [
      `Four! ${striker} finds the gap off ${bowler}.`,
      `Crisp boundary from ${striker}, 4 runs off ${bowler}.`,
      `Driven away cleanly by ${striker} for 4.`,
    ]);
  }
  if (ball.runsOffBat === 0 && ball.extrasRuns === 0) {
    return hashPick(ball.eventKey, [
      `Dot ball. Tight line from ${bowler} to ${striker}.`,
      `${striker} defends solidly off ${bowler}, no run.`,
      `Beaten past the outside edge, dot ball from ${bowler}.`,
    ]);
  }
  const total = ball.runsOffBat + ball.extrasRuns;
  const extraSuffix =
    ball.extrasType === 'bye' ? ' (bye)' : ball.extrasType === 'legbye' ? ' (leg-bye)' : '';
  return hashPick(ball.eventKey, [
    `${striker} works ${bowler} for ${total}${extraSuffix}.`,
    `Quick ${total}${extraSuffix} taken by ${striker} off ${bowler}.`,
  ]);
}

async function persistCache(eventKey: string, text: string, provider: string): Promise<void> {
  memoryCache.set(eventKey, { text, provider });
  if (!hasDatabaseConfig()) return;
  try {
    await query(
      `INSERT INTO commentary_cache (event_key, text, provider)
       VALUES ($1, $2, $3)
       ON CONFLICT (event_key) DO NOTHING`,
      [eventKey, text, provider]
    );
  } catch {
    // Cache writes must never disrupt gameplay.
  }
}

async function getFromCache(eventKey: string): Promise<{ text: string; provider: string } | null> {
  const mem = memoryCache.get(eventKey);
  if (mem) return mem;
  if (!hasDatabaseConfig()) return null;
  try {
    const res = await query<{ text: string; provider: string }>(
      `SELECT text, provider FROM commentary_cache WHERE event_key = $1 LIMIT 1`,
      [eventKey]
    );
    const row = res.rows[0];
    if (row) {
      memoryCache.set(eventKey, row);
      return row;
    }
  } catch {
    // Fall through cleanly.
  }
  return null;
}

/**
 * Generate and cache commentary in batches (~20 upcoming scripted balls) so free-tier quotas
 * stretch across entire matches and loops reuse cached lines.
 */
export async function prewarmCommentaryBatch(deliveries: ScriptedDelivery[]): Promise<void> {
  if (!isLlmConfigured() || deliveries.length === 0) return;

  const missing: ScriptedDelivery[] = [];
  for (const d of deliveries) {
    if (missing.length >= 20) break;
    if (inFlightBatches.has(d.eventKey)) continue;
    const cached = await getFromCache(d.eventKey);
    if (!cached) missing.push(d);
  }

  if (missing.length === 0) return;
  for (const d of missing) inFlightBatches.add(d.eventKey);

  try {
    const payload = missing.map((d, idx) => ({
      idx,
      over: d.over,
      ballInOver: d.ballInOver,
      striker: d.striker,
      bowler: d.bowler,
      runsOffBat: d.runsOffBat,
      extrasType: d.extrasType,
      extrasRuns: d.extrasRuns,
      wicketType: d.wicketType,
      dismissedPlayer: d.dismissedPlayer,
    }));

    const result = await generateText({
      feature: 'commentary',
      system: [
        'Write crisp one-line T20 cricket commentary (max 18 words each) for each delivery.',
        'Use ONLY player names and numbers present in that delivery object. Do NOT invent scores, overs, or names.',
        'Return ONLY a JSON object: {"lines": ["line for idx 0", ...]}.',
      ].join('\n'),
      prompt: JSON.stringify(payload),
      timeoutMs: 8000,
      maxTokens: 900,
      jsonMode: true,
    });

    let lines: string[] = [];
    if (result) {
      try {
        const parsed = JSON.parse(result.text) as { lines?: unknown };
        if (Array.isArray(parsed.lines)) {
          lines = parsed.lines.map((x) => (typeof x === 'string' ? x.trim() : ''));
        }
      } catch {
        lines = [];
      }
    }

    for (let i = 0; i < missing.length; i++) {
      const delivery = missing[i]!;
      const candidate = lines[i] ?? '';
      if (candidate && validateBallCommentary(candidate, delivery)) {
        await persistCache(delivery.eventKey, candidate, result?.provider ?? 'llm');
      } else {
        await persistCache(delivery.eventKey, buildTemplateCommentary(delivery), 'template');
      }
    }
  } finally {
    for (const d of missing) inFlightBatches.delete(d.eventKey);
  }
}

/**
 * Resolve commentary for a newly emitted ball (cache hit -> instant; miss -> template fallback),
 * persist it to `balls.commentary`, and return it for the separate WS commentary event.
 */
export async function attachCommentaryForBall(
  ball: BallRecord,
  upcomingWindow: ScriptedDelivery[]
): Promise<{ text: string; provider: string }> {
  const cached = await getFromCache(ball.eventKey);
  const resolved = cached ?? {
    text: buildTemplateCommentary(ball),
    provider: 'template',
  };

  if (hasDatabaseConfig()) {
    try {
      await query(
        `UPDATE balls SET commentary = $2 WHERE match_id = $1 AND seq = $3`,
        [ball.matchId, resolved.text, ball.seq]
      );
    } catch {
      // Non-fatal.
    }
  }

  // Trigger background batch prewarm for upcoming balls without awaiting it.
  if (!cached && upcomingWindow.length > 0) {
    void prewarmCommentaryBatch(upcomingWindow);
  }

  return resolved;
}
