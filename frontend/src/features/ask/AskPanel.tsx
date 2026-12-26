import { useState, type FormEvent } from 'react';
import { ApiError, apiPost } from '../../lib/api.ts';

interface Props {
  matchId: string;
}

const QUICK_QUESTIONS = [
  'Current score?',
  'Who is the top scorer?',
  'Top wicket-taker?',
  'Run rate?',
  'Extras?',
  'Last over?',
];

export function AskPanel({ matchId }: Props) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitQuestion(q: string) {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setBusy(true);
    setError(null);
    setQuestion(trimmed);
    try {
      const res = await apiPost<{ answer: string }>(
        `/api/matches/${encodeURIComponent(matchId)}/ask`,
        { question: trimmed }
      );
      setAnswer(res.answer);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not answer right now.');
    } finally {
      setBusy(false);
    }
  }

  function handleForm(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  return (
    <section aria-label="Ask the match">
      <h2 className="section-title">Ask the Match</h2>
      <p className="panel-note">
        Answers come strictly from the recorded ball-by-ball scorebook. No invented stats.
      </p>

      <div className="chip-row" role="group" aria-label="Suggested questions">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => void submitQuestion(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <form className="chat-form" onSubmit={handleForm}>
        <input
          className="field"
          type="text"
          maxLength={240}
          placeholder="Ask about score, run rate, extras, or a player..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={busy}
          aria-label="Ask a question about this match"
        />
        <button type="submit" className="btn btn-primary" disabled={busy || question.trim().length < 2}>
          {busy ? '...' : 'Ask'}
        </button>
      </form>

      {error && (
        <p className="msg-err" role="alert">
          {error}
        </p>
      )}
      {answer && (
        <p className="locked-note" role="status" style={{ marginTop: '12px' }}>
          {answer}
        </p>
      )}
    </section>
  );
}
