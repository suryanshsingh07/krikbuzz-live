import { hasDatabaseConfig, query } from '../db/client.js';
import type { BallRecord } from '../engine/script.js';
import type { Scoreboard } from '../engine/scoreboard.js';
import { extractNumbers } from './commentary.js';
import { generateText, isLlmConfigured } from './llm.js';

export interface InningsHighlight {
  label: string;
  detail: string;
}

export interface InningsSummaryRecord {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summaryText: string;
  highlights: InningsHighlight[];
  provider: string;
}

/**
 * Pick 3 factual highlights purely in code from real innings events.
 */
export function selectInningsHighlights(
  inningsBalls: BallRecord[],
  sb: Scoreboard,
  innings: 1 | 2
): InningsHighlight[] {
  const inn = innings === 1 ? sb.innings1 : sb.innings2;
  if (!inn) return [];

  const highlights: InningsHighlight[] = [];

  // 1. Top batter knock
  const topBatter = [...inn.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  if (topBatter) {
    highlights.push({
      label: 'Top Knock',
      detail: `${topBatter.name} scored ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours}x4, ${topBatter.sixes}x6).`,
    });
  }

  // 2. Best bowler spell
  const topBowler = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  if (topBowler) {
    highlights.push({
      label: 'Best Bowling',
      detail: `${topBowler.name} returned ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs.`,
    });
  }

  // 3. Biggest over (runs)
  const overRuns = new Map<number, number>();
  for (const ball of inningsBalls.filter((b) => b.innings === innings)) {
    overRuns.set(ball.over, (overRuns.get(ball.over) ?? 0) + ball.runsOffBat + ball.extrasRuns);
  }
  let bestOver = 0;
  let bestOverRuns = -1;
  for (const [over, runs] of overRuns.entries()) {
    if (runs > bestOverRuns) {
      bestOver = over;
      bestOverRuns = runs;
    }
  }
  if (bestOver > 0) {
    highlights.push({
      label: 'Biggest Over',
      detail: `Over ${bestOver} produced ${bestOverRuns} runs.`,
    });
  }

  return highlights.slice(0, 3);
}

/** Verify every number in the worded summary appears in the factual source text. */
export function validateSummaryNumbers(candidate: string, allowedFactsText: string): boolean {
  const allowed = new Set(extractNumbers(allowedFactsText));
  for (const num of extractNumbers(candidate)) {
    if (!allowed.has(num)) return false;
  }
  return candidate.trim().length >= 15 && candidate.trim().length <= 500;
}

export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  innings: 1 | 2,
  sb: Scoreboard,
  inningsBalls: BallRecord[]
): Promise<InningsSummaryRecord | null> {
  const inn = innings === 1 ? sb.innings1 : sb.innings2;
  if (!inn) return null;

  const highlights = selectInningsHighlights(inningsBalls, sb, innings);
  const fallbackText = `${inn.battingTeam} finished on ${inn.runs}/${inn.wickets} in ${inn.overs} overs (RR ${inn.runRate.toFixed(2)}). ${highlights.map((h) => h.detail).join(' ')}`;

  let summaryText = fallbackText;
  let provider = 'template';

  if (isLlmConfigured()) {
    const facts = JSON.stringify({
      battingTeam: inn.battingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      runRate: inn.runRate.toFixed(2),
      highlights,
    });

    const llm = await generateText({
      feature: 'summary',
      system: [
        'Write a crisp 2-sentence cricket innings summary using ONLY the exact numbers and names in the JSON facts.',
        'Do not invent any extra numbers, comparisons, or events.',
      ].join('\n'),
      prompt: facts,
      timeoutMs: 5000,
      maxTokens: 160,
    });

    if (llm && validateSummaryNumbers(llm.text, facts)) {
      summaryText = llm.text.trim();
      provider = llm.provider;
    }
  }

  if (hasDatabaseConfig()) {
    try {
      await query(
        `INSERT INTO innings_summaries (match_id, cycle, innings, summary_text, highlights, provider)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)
         ON CONFLICT (match_id, cycle, innings) DO NOTHING`,
        [matchId, cycle, innings, summaryText, JSON.stringify(highlights), provider]
      );
    } catch {
      // Non-fatal.
    }
  }

  return { matchId, cycle, innings, summaryText, highlights, provider };
}
