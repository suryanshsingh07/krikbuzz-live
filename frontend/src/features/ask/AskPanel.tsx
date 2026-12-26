import { History, Mic, Plus, Send, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useToast } from '../../components/Toast.tsx';
import { ApiError, apiPost } from '../../lib/api.ts';

interface Props {
  matchId: string;
  fullHeight?: boolean;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: number;
}

interface ChatSession {
  id: string;
  matchId: string;
  title: string;
  updatedAt: number;
  messages: ChatMsg[];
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

function storageKey(matchId: string): string {
  return `krikbuzz-ask-sessions:${matchId}`;
}

function loadSessions(matchId: string): ChatSession[] {
  try {
    const raw = localStorage.getItem(storageKey(matchId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSessions(matchId: string, sessions: ChatSession[]) {
  try {
    localStorage.setItem(storageKey(matchId), JSON.stringify(sessions.slice(0, 30)));
  } catch {
    // Ignore storage quota errors.
  }
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatShortTime(ts: number): string {
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AskPanel({ matchId, fullHeight = false }: Props) {
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessions(matchId));
  const [activeId, setActiveId] = useState<string | null>(() => {
    const list = loadSessions(matchId);
    return list[0]?.id ?? null;
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const { showToast } = useToast();
  const voiceSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

  // Reload sessions when user switches matchId.
  useEffect(() => {
    const list = loadSessions(matchId);
    setSessions(list);
    setActiveId(list[0]?.id ?? null);
    setQuestion('');
  }, [matchId]);

  const activeSession = sessions.find((s) => s.id === activeId) ?? null;
  const messages = activeSession?.messages ?? [];

  // Smoothly scroll to the newest message whenever messages grow.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy]);

  function startNewChat() {
    setActiveId(null);
    setQuestion('');
    setHistoryOpen(false);
  }

  function deleteSession(id: string) {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveSessions(matchId, next);
      if (activeId === id) {
        setActiveId(next[0]?.id ?? null);
      }
      return next;
    });
  }

  async function submitQuestion(q: string) {
    const trimmed = q.trim();
    if (trimmed.length < 2 || busy) return;
    setBusy(true);
    setQuestion('');

    const now = Date.now();
    const userMsg: ChatMsg = { id: makeId(), role: 'user', text: trimmed, ts: now };
    let sessionId = activeId;

    setSessions((prev) => {
      let next: ChatSession[];
      if (sessionId && prev.some((s) => s.id === sessionId)) {
        next = prev
          .map((s) =>
            s.id === sessionId
              ? { ...s, updatedAt: now, messages: [...s.messages, userMsg] }
              : s
          )
          .sort((a, b) => b.updatedAt - a.updatedAt);
      } else {
        sessionId = makeId();
        const created: ChatSession = {
          id: sessionId,
          matchId,
          title: trimmed.length > 44 ? `${trimmed.slice(0, 44)}...` : trimmed,
          updatedAt: now,
          messages: [userMsg],
        };
        next = [created, ...prev];
        setActiveId(sessionId);
      }
      saveSessions(matchId, next);
      return next;
    });

    try {
      const res = await apiPost<{ answer: string }>(
        `/api/matches/${encodeURIComponent(matchId)}/ask`,
        { question: trimmed }
      );
      const botMsg: ChatMsg = { id: makeId(), role: 'assistant', text: res.answer, ts: Date.now() };
      setSessions((prev) => {
        const next = prev
          .map((s) =>
            s.id === sessionId
              ? { ...s, updatedAt: botMsg.ts, messages: [...s.messages, botMsg] }
              : s
          )
          .sort((a, b) => b.updatedAt - a.updatedAt);
        saveSessions(matchId, next);
        return next;
      });
    } catch (err) {
      const errText = err instanceof ApiError ? err.message : 'Could not answer right now.';
      showToast(errText, 'error');
      const botMsg: ChatMsg = { id: makeId(), role: 'assistant', text: errText, ts: Date.now() };
      setSessions((prev) => {
        const next = prev.map((s) =>
          s.id === sessionId ? { ...s, updatedAt: botMsg.ts, messages: [...s.messages, botMsg] } : s
        );
        saveSessions(matchId, next);
        return next;
      });
    } finally {
      setBusy(false);
    }
  }

  function handleVoiceAsk() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || listening) return;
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
      showToast('Voice input failed. Type your question instead.', 'error');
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
    <section
      className={`ask-shell ${fullHeight ? 'ask-shell-full' : ''}`}
      aria-label="Ask the match"
    >
      <div className="ask-header">
        <div>
          <h2 className="section-title" style={{ marginBottom: 2, borderBottom: 'none', paddingBottom: 0 }}>
            Ask the Match
          </h2>
          <p className="panel-note" style={{ margin: 0, fontSize: '0.8rem' }}>
            Strictly from the recorded ball-by-ball scorebook. No invented stats.
          </p>
        </div>
        <div className="ask-header-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            title="Chat history"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <History size={15} />
              <span>History ({sessions.length})</span>
            </span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={startNewChat}
            title="Start a new chat"
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Plus size={15} />
              <span>New</span>
            </span>
          </button>
        </div>
      </div>

      {historyOpen && (
        <>
          <div
            className="ask-history-backdrop"
            onClick={() => setHistoryOpen(false)}
            aria-hidden="true"
          />
          <div className="ask-history-panel" role="region" aria-label="Saved chat history">
            {sessions.length === 0 ? (
              <p className="empty-note" style={{ margin: 0 }}>No saved chats for this match yet.</p>
            ) : (
              <ul className="ask-history-list">
                {sessions.map((s) => (
                  <li
                    key={s.id}
                    className={`ask-history-item ${s.id === activeId ? 'active' : ''}`}
                  >
                    <button
                      type="button"
                      className="ask-history-select"
                      onClick={() => {
                        setActiveId(s.id);
                        setHistoryOpen(false);
                      }}
                    >
                      <strong>{s.title}</strong>
                      <span>
                        {s.messages.length} msgs · {formatShortTime(s.updatedAt)}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="toast-close"
                      onClick={() => deleteSession(s.id)}
                      aria-label={`Delete chat ${s.title}`}
                      title="Delete chat"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {/* Top-to-bottom scrollable message stream */}
      <div className="ask-messages" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="ask-empty">
            <p className="panel-note" style={{ marginBottom: 10 }}>
              Pick a quick question or type below to start. Your chat is saved automatically.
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
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`ask-bubble ask-bubble-${m.role}`}>
              <span className="ask-bubble-meta">
                {m.role === 'user' ? 'You' : 'Scorebook AI'} ·{' '}
                {new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
              <p className="ask-bubble-text">{m.text}</p>
            </div>
          ))
        )}
        {busy && (
          <div className="ask-bubble ask-bubble-assistant">
            <span className="ask-bubble-meta">Scorebook AI</span>
            <p className="ask-bubble-text" style={{ color: 'var(--ink-muted)' }}>
              Checking recorded balls...
            </p>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Bottom fixed composer */}
      <div className="ask-composer">
        {messages.length > 0 && (
          <div className="chip-row ask-quick-strip" role="group" aria-label="Quick prompts">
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
        )}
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
              title="Ask using voice"
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Mic size={16} />
                <span>{listening ? 'Listening...' : 'Voice'}</span>
              </span>
            </button>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || question.trim().length < 2}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Send size={15} />
              <span>{busy ? '...' : 'Ask'}</span>
            </span>
          </button>
        </form>
      </div>
    </section>
  );
}
