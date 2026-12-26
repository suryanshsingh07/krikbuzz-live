import { useState, type FormEvent } from 'react';
import { ApiError, apiPost } from '../../lib/api.ts';

interface Props {
  matchId: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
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
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const voiceSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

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

  function handleVoiceAsk() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || listening) return;
    setError(null);
    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim() ?? '';
      if (transcript) {
        void submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setError('Voice input failed. Type your question below.');
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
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
        {voiceSupported && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={handleVoiceAsk}
            aria-label="Ask using voice"
          >
            {listening ? 'Listening...' : 'Voice'}
          </button>
        )}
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
