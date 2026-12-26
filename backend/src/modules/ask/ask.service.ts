import { answerMatchQuestion } from '../../ai/ask.js';
import { getMatchWithScoreboard } from '../matches/matches.service.js';

export async function askMatch(matchId: string, question: string): Promise<{ answer: string }> {
  const { scoreboard } = await getMatchWithScoreboard(matchId);
  const result = await answerMatchQuestion(question, scoreboard);
  return { answer: result.answer };
}
