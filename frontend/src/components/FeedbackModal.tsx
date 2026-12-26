import { Lightbulb, MessageSquare, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, apiPost } from '../lib/api.ts';
import { Button } from './Button.tsx';
import { useToast } from './Toast.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function FeedbackModal({ open, onClose }: Props) {
  const [kind, setKind] = useState<'feedback' | 'suggestion'>('feedback');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { showToast } = useToast();

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (message.trim().length < 3) return;
    setSubmitting(true);
    try {
      const label = kind === 'suggestion' ? 'Suggestion' : 'Feedback';
      await apiPost('/api/bugs', {
        pageUrl: typeof window !== 'undefined' ? window.location.href : '/',
        deviceInfo: `${label} · ${typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : ''}`,
        description: `[${label}] ${message.trim()}`,
      });
      showToast(`${label} sent to the team. Thank you!`, 'success', 3500);
      setMessage('');
      onClose();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not send right now.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bug-modal-overlay" role="dialog" aria-modal="true" aria-label="Feedback and suggestions">
      <div className="bug-modal" style={{ borderTopColor: '#0F4D3A' }}>
        <div className="bug-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquare size={18} />
            <strong>Feedback &amp; Suggestions</strong>
          </div>
          <button type="button" className="toast-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="auth-stack" onSubmit={(e) => void handleSubmit(e)}>
          <div className="bucket-row" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 4 }}>
            <button
              type="button"
              className={`btn btn-sm ${kind === 'feedback' ? 'btn-primary' : ''}`}
              onClick={() => setKind('feedback')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MessageSquare size={14} /> Feedback
              </span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${kind === 'suggestion' ? 'btn-primary' : ''}`}
              onClick={() => setKind('suggestion')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Lightbulb size={14} /> Suggestion
              </span>
            </button>
          </div>

          <div className="input-group">
            <label className="form-label" htmlFor="fb-text">
              {kind === 'suggestion' ? 'What should we improve or add?' : 'Share your experience'}
            </label>
            <textarea
              id="fb-text"
              className="auth-input"
              style={{ minHeight: 110, padding: 12, resize: 'vertical' }}
              placeholder={
                kind === 'suggestion'
                  ? 'E.g. Add player comparison charts or dark pitch mode...'
                  : 'Tell us what worked well or what felt confusing...'
              }
              required
              minLength={3}
              maxLength={950}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>

          <div className="notfound-actions" style={{ marginTop: 0, justifyContent: 'flex-end' }}>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Send {kind}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
