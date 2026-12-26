import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, apiPost } from '../../lib/api.ts';
import type { AuthUser } from '../../lib/auth.ts';

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

interface Props {
  matchId: string;
  messages: ChatMessage[];
  user: AuthUser | null;
  onRequestAuth: () => void;
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatPanel({ matchId, messages, user, onRequestAuth }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setFeedback(null);
    try {
      await apiPost(`/api/matches/${encodeURIComponent(matchId)}/chat`, { text: trimmed });
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setFeedback('Message blocked by moderation.');
        } else if (err.status === 429) {
          setFeedback('Slow down — max 5 messages every 10 seconds.');
        } else {
          setFeedback(err.message);
        }
      } else {
        setFeedback('Could not send message. Try again.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label="Match chat">
      <h2 className="section-title">Fan Chat</h2>

      <ol className="chat-list" ref={listRef}>
        {messages.length === 0 ? (
          <li className="empty-note">No messages yet. Start the thread.</li>
        ) : (
          messages.map((msg) => (
            <li key={msg.id} className="chat-item">
              <div className="chat-head">
                <strong>{msg.userName}</strong>
                <span className="chat-time">{formatClock(msg.createdAt)}</span>
              </div>
              {/* React escapes text nodes by default — never render HTML here. */}
              <p className="chat-text">{msg.text}</p>
            </li>
          ))
        )}
      </ol>

      <form className="chat-form" onSubmit={(e) => void handleSubmit(e)}>
        <input
          className="field"
          type="text"
          maxLength={300}
          placeholder={user ? 'Write a message...' : 'Sign in to join chat'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={sending}
          aria-label="Chat message"
        />
        <button type="submit" className="btn btn-primary" disabled={sending || (Boolean(user) && !text.trim())}>
          {sending ? '...' : 'Send'}
        </button>
      </form>

      {feedback && (
        <p className="msg-err" role="alert">
          {feedback}
        </p>
      )}
    </section>
  );
}
